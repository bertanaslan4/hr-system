'use client';

import { AppShell } from '../../components/app-shell';
import { CalendarView } from '../../components/calendar-view';
import { useRequireSession, useSignOut } from '../../lib/use-session';

export default function CalendarPage() {
  const session = useRequireSession();
  const signOut = useSignOut();

  if (!session) return null;

  return (
    <AppShell role={session.user.role} active="calendar" breadcrumb="Takvim" onLogout={signOut}>
      <CalendarView token={session.accessToken} />
    </AppShell>
  );
}
