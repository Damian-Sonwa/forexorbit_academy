import { unexpectedBody } from '@/lib/public-error';
/**
 * Reminders API Route
 * GET: Get user's reminders
 * POST: Create reminder
 * PUT: Update reminder
 * DELETE: Delete reminder
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { withAuth, AuthRequest } from '@/lib/auth-middleware';
import { getDb } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { checkReminder, isObjectIdString } from '@/lib/personal-items';
import { createNotification } from '@/lib/notifications';

export interface Reminder {
  _id?: string;
  userId: string;
  type: 'live_class' | 'task_deadline' | 'consultation' | 'custom';
  title: string;
  description?: string;
  scheduledAt: Date;
  relatedId?: string; // Task ID, class ID, consultation ID, etc.
  completed: boolean;
  createdAt: Date;
  metadata?: Record<string, any>;
}

async function getReminders(req: AuthRequest, res: NextApiResponse) {
  try {
    const db = await getDb();
    const reminders = db.collection('reminders');

    const query: any = { userId: req.user!.userId };
    
    // Optional filters
    if (req.query.completed === 'true') {
      query.completed = true;
    } else if (req.query.completed === 'false') {
      query.completed = false;
    }

    if (req.query.type) {
      query.type = req.query.type;
    }

    // Get upcoming reminders by default
    if (req.query.upcoming === 'true') {
      query.scheduledAt = { $gte: new Date() };
    }

    const reminderDocs = await reminders
      .find(query)
      .sort({ scheduledAt: 1 })
      .toArray();

    const result = reminderDocs.map((reminder) => ({
      _id: reminder._id.toString(),
      userId: reminder.userId,
      type: reminder.type,
      title: reminder.title,
      description: reminder.description,
      scheduledAt: reminder.scheduledAt,
      relatedId: reminder.relatedId,
      completed: reminder.completed || false,
      createdAt: reminder.createdAt,
      metadata: reminder.metadata || {},
    }));

    res.json({ reminders: result });
  } catch (error: unknown) {
    console.error('Get reminders error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function createReminder(req: AuthRequest, res: NextApiResponse) {
  try {
    const db = await getDb();
    const reminders = db.collection('reminders');

    // Types, allowed values and sizes checked (lib/personal-items.js, penetration test F-07).
    const checked = checkReminder(req.body);
    if (!checked.ok) return res.status(checked.status).json({ error: checked.error, field: checked.field });
    const { type, title, description, scheduledAt, relatedId, metadata } = checked.value as Partial<Reminder>;
    const scheduledDate = scheduledAt as Date;

    const reminder: Omit<Reminder, '_id'> = {
      userId: req.user!.userId,
      type: type as Reminder['type'],
      title: title as string,
      description: description || undefined,
      scheduledAt: scheduledDate,
      relatedId: relatedId || undefined,
      completed: false,
      createdAt: new Date(),
      metadata: metadata || {},
    };

    const result = await reminders.insertOne(reminder);

    // Create a notification for the reminder (if scheduled in the future)
    if (scheduledDate > new Date()) {
      // Schedule notification 15 minutes before reminder
      const notificationTime = new Date(scheduledDate.getTime() - 15 * 60 * 1000);
      
      // Store reminder notification metadata
      await createNotification({
        type: 'live_class_reminder',
        title: `Reminder: ${title}`,
        message: description || `Don't forget: ${title}`,
        userId: req.user!.userId,
        relatedId: result.insertedId.toString(),
        metadata: {
          reminderId: result.insertedId.toString(),
          scheduledAt: scheduledDate.toISOString(),
          notificationTime: notificationTime.toISOString(),
        },
      });
    }

    res.status(201).json({
      success: true,
      reminder: {
        ...reminder,
        _id: result.insertedId.toString(),
      },
    });
  } catch (error: unknown) {
    console.error('Create reminder error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function updateReminder(req: AuthRequest, res: NextApiResponse) {
  try {
    const { reminderId } = req.query;

    if (!isObjectIdString(reminderId)) {
      return res.status(400).json({ error: 'Reminder ID is required' });
    }
    const checked = checkReminder(req.body, { partial: true });
    if (!checked.ok) return res.status(checked.status).json({ error: checked.error, field: checked.field });
    const updates = checked.value as Record<string, any>;

    const db = await getDb();
    const reminders = db.collection('reminders');

    // Verify reminder belongs to user
    const reminder = await reminders.findOne({
      _id: new ObjectId(reminderId),
      userId: req.user!.userId,
    });

    if (!reminder) {
      return res.status(404).json({ error: 'Reminder not found or unauthorized' });
    }

    // Build update object
    const updateData: any = {};
    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.scheduledAt) updateData.scheduledAt = updates.scheduledAt;
    if (updates.completed !== undefined) updateData.completed = updates.completed;
    if (updates.metadata !== undefined) updateData.metadata = updates.metadata;

    await reminders.updateOne(
      { _id: new ObjectId(reminderId) },
      { $set: updateData }
    );

    res.json({ success: true });
  } catch (error: unknown) {
    console.error('Update reminder error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function deleteReminder(req: AuthRequest, res: NextApiResponse) {
  try {
    const { reminderId } = req.query;

    if (!isObjectIdString(reminderId)) {
      return res.status(400).json({ error: 'Reminder ID is required' });
    }

    const db = await getDb();
    const reminders = db.collection('reminders');

    // Verify reminder belongs to user
    const reminder = await reminders.findOne({
      _id: new ObjectId(reminderId),
      userId: req.user!.userId,
    });

    if (!reminder) {
      return res.status(404).json({ error: 'Reminder not found or unauthorized' });
    }

    await reminders.deleteOne({ _id: new ObjectId(reminderId) });

    res.json({ success: true });
  } catch (error: unknown) {
    console.error('Delete reminder error:');
    res.status(500).json(unexpectedBody('api', error));
  }
}

async function handler(req: AuthRequest, res: NextApiResponse) {
  switch (req.method) {
    case 'GET':
      return getReminders(req, res);
    case 'POST':
      return createReminder(req, res);
    case 'PUT':
      return updateReminder(req, res);
    case 'DELETE':
      return deleteReminder(req, res);
    default:
      return res.status(405).json({ error: 'Method not allowed' });
  }
}

export default withAuth(handler);

