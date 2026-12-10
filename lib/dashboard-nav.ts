/**
 * Role-aware destinations for the shared dashboard header (components/Header.tsx): the workspace
 * label beside the logo and the Settings menu. Navigation only; every page and API enforces its own
 * role rules on the server, so nothing here grants access.
 */

export type Role = 'student' | 'instructor' | 'admin' | 'superadmin' | string;
export type SettingsLink = { href: string; label: string; hint: string };

const isStaff = (role: Role) => role === 'admin' || role === 'superadmin';

/** The workspace named beside the logo. Students in the practice area see that it is simulated. */
export function workspaceLabel(role: Role | undefined, surface: string): string | null {
  if (!role) return null;
  if (role === 'superadmin') return 'Super Admin workspace';
  if (role === 'admin') return 'Admin workspace';
  if (role === 'instructor') return 'Instructor workspace';
  return surface === 'practice' ? 'Practice · simulated' : 'Academy';
}

/**
 * The Settings menu for a role: the personal settings hub (/profile, the same sections its own
 * navigation shows; Learning is for students only) and, for admins, the platform settings page.
 */
export function settingsLinks(role: Role | undefined): SettingsLink[] {
  if (!role) return [];
  const links: SettingsLink[] = [
    { href: '/profile', label: 'Profile', hint: 'Name, photo and contact details' },
    ...(role === 'student' ? [{ href: '/profile?section=learning', label: 'Learning', hint: 'Level, goals and topics' }] : []),
    { href: '/profile?section=security', label: 'Security', hint: 'Password and signed-in devices' },
    { href: '/settings/communication', label: 'Notifications', hint: 'Email, push and in-app alerts' },
    { href: '/profile?section=appearance', label: 'Appearance', hint: 'Light or dark theme' },
  ];
  if (isStaff(role)) links.push({ href: '/admin/settings', label: 'Platform settings', hint: 'Configuration status (read-only)' });
  return links;
}
