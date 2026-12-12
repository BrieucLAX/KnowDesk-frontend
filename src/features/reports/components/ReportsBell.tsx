import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell } from 'lucide-react';
import { NotificationPanel } from '../../notifications/components/NotificationPanel';
import { useNotifications } from '../../notifications/hooks/useNotifications';
import '../reports.css';

interface ReportsBellProps {
  /** L'écran « Signalements » est affiché : ses notifications sont lues. */
  active: boolean;
  onOpen: () => void;
}

/**
 * Cloche de l'en-tête (KD-48) : les nouveaux signalements, et rien d'autre. Montée seulement quand le
 * module `notifications` est masqué (`AppLayout`) ; sinon la cloche du menu les montre déjà.
 */
export function ReportsBell({ active, onOpen }: ReportsBellProps) {
  const [open, setOpen] = useState(false);
  const { notifications, unreadCount, loading, markAsRead, markAllAsRead, refetch } = useNotifications('/reports/notifications');

  useEffect(() => {
    if (active && unreadCount > 0) void markAllAsRead();
  }, [active, unreadCount, markAllAsRead]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button" className="topbar__icon-btn reports-bell" aria-haspopup="dialog" aria-expanded={open}
        aria-label={unreadCount > 0 ? `Signalements : ${unreadCount} ${unreadCount > 1 ? 'nouveaux' : 'nouveau'}` : 'Signalements'}
        onClick={() => { setOpen(true); void refetch(); }}
      >
        <Bell size={20} aria-hidden="true" />
        {unreadCount > 0 && <span className="sidenav__badge reports-bell__badge" aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>
      {open && createPortal(
        <NotificationPanel
          className="notif-panel--header" notifications={notifications} loading={loading}
          onMarkAsRead={markAsRead} onMarkAllRead={markAllAsRead} onClose={close}
          onOpenReports={() => { close(); onOpen(); }}
        />,
        document.body,
      )}
    </>
  );
}
