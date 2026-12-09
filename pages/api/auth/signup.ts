/**
 * Signup API Route
 * Creates new user account with email/password
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import bcrypt from 'bcryptjs';
import { getDb } from '@/lib/mongodb';
import { startSession } from '@/lib/session-auth';
import { unexpectedBody } from '@/lib/public-error';
import { isDuplicateKey, signupConflict } from '@/lib/signup-conflict';
import { PUBLIC_SIGNUP_ROLES } from '@/lib/account-approval';
import { createNotificationsForUsers } from '@/lib/notifications';
import { SIGNUP_RULES, createAuthLimiter, sendRefusal } from '@/lib/auth-rate-limit';
import { clientAddress } from '@/lib/client-ip';
import { checkSignupFields } from '@/lib/signup-input';

const signupLimiter = createAuthLimiter(SIGNUP_RULES);

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { email, password, name, role = 'student' } = body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    // Public signup creates students and instructors only. Admin accounts are provisioned by the
    // Super Admin through user management; Super Admin is set up by its own script.
    if (!PUBLIC_SIGNUP_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid role' });
    }

    // Email format and length, name, and the same password rule as password reset.
    const fields = checkSignupFields({ email, password, name });
    if (!fields.ok) {
      return res.status(fields.status).json({ error: fields.error, code: fields.code });
    }
    const emailNorm = fields.email;
    const nameTrim = fields.name;

    // Counted before the duplicate check, password hash and insert.
    const limit = await signupLimiter.consume({ ip: clientAddress(req), email: emailNorm, getDb });
    if (!limit.allowed) return sendRefusal(res, limit);

    const db = await getDb();
    const users = db.collection('users');

    const existingUser = await users.findOne({ email: emailNorm });
    const conflict = signupConflict(existingUser, null);
    if (conflict) {
      return res.status(conflict.status).json(conflict.body);
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Determine approval status:
    // - Students: automatically approved
    // - Instructors: require Super Admin approval (pending)
    const status = role === 'student' ? 'approved' : 'pending';

    // Create user
    const result = await users.insertOne({
      email: emailNorm,
      password: hashedPassword,
      name: nameTrim,
      role,
      status, // Add status field: 'pending', 'approved', or 'rejected'
      // New students must finish onboarding before using the app (lib/onboarding-gate.js). Set by
      // the server only; accounts created before this field existed are never held.
      ...(role === 'student' ? { onboardingRequired: true } : {}),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Phase 13: a pending account is announced to the Super Admin only (approval is theirs alone),
    // once per account (dedupe key), and a failed notification never fails the signup.
    if (status === 'pending') {
      try {
        const superAdmins = await users.find({ role: 'superadmin' }, { projection: { _id: 1 } }).limit(20).toArray();
        if (superAdmins.length) {
          await createNotificationsForUsers(superAdmins.map((u) => String(u._id)), {
            type: 'system_alert',
            title: 'Account waiting for approval',
            message: `A new ${role} account (${nameTrim}) is waiting for your approval.`,
            roleTarget: 'superadmin',
            relatedId: result.insertedId.toString(),
            dedupeKey: `pending-account:${result.insertedId.toString()}`,
          });
        }
      } catch {
        console.error(JSON.stringify({ event: 'signupApprovalNotify', result: 'failed' }));
      }
    }

    // Only an approved account (students are auto-approved) is signed in. Pending accounts wait
    // for the Super Admin's decision and get no session.
    const signedIn = status === 'approved';
    if (signedIn) {
      await startSession(res, db, { userId: result.insertedId.toString(), sessionGeneration: 0 });
    }

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      signedIn,
      user: {
        id: result.insertedId.toString(),
        email: emailNorm,
        name: nameTrim,
        role,
        status,
        onboardingRequired: role === 'student',
        onboardingCompleted: false,
      },
      message: status === 'pending' 
        ? 'Your registration is pending approval. You will be notified once approved.'
        : 'Registration successful!',
    });
  } catch (error: any) {
    if (isDuplicateKey(error)) {
      return res.status(400).json(signupConflict(true, false)!.body);
    }
    res.status(500).json(unexpectedBody('signup', error));
  }
}

