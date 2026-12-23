import { useCallback, useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { ShellOutletContext } from '../components/shell/AppShell.js';
import { getNotifications, markAllNotificationsRead, markNotificationRead, type InboxNotification } from '../services/api.js';

export default function NotificationsPage() {
  const { getToken } = useOutletContext<ShellOutletContext>();
  const [items, setItems] = useState<InboxNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getNotifications(await getToken(), { unreadOnly, limit: 100 });
      setItems(result.items); setUnreadCount(result.unreadCount); setError('');
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not load notifications.'); }
    finally { setLoading(false); }
  }, [getToken, unreadOnly]);
  useEffect(() => { void load(); }, [load]);

  const markRead = async (item: InboxNotification) => {
    try {
      await markNotificationRead(item.id, await getToken());
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, readAt: new Date().toISOString() } : row));
      setUnreadCount((count) => Math.max(0, count - (item.readAt ? 0 : 1)));
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not update notification.'); }
  };
  const markAllRead = async () => {
    try { await markAllNotificationsRead(await getToken()); await load(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : 'Could not update notifications.'); }
  };

  return <section className="queue-page inbox-page">
    <div className="queue-hero"><div><p className="eyebrow">PERSONAL WORK INBOX</p><h1>Notifications</h1><p className="queue-hero-copy">Updates and review requests addressed to your account. Opening a notice never changes a financial record.</p></div><button className="secondary-button" type="button" disabled={unreadCount === 0} onClick={() => void markAllRead()}>Mark all read ({unreadCount})</button></div>
    <div className="ql-tabs" role="tablist" aria-label="Notification filter"><button className={`ql-tab${!unreadOnly ? ' is-active' : ''}`} role="tab" aria-selected={!unreadOnly} onClick={() => setUnreadOnly(false)}>All updates</button><button className={`ql-tab${unreadOnly ? ' is-active' : ''}`} role="tab" aria-selected={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread {unreadCount}</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading ? <p className="empty-state" role="status">Loading notifications…</p> : items.length === 0 ? <p className="empty-state">You’re all caught up. New updates for your account will appear here.</p> : <div className="inbox-list">
      {items.map((item) => <article className={`inbox-card${item.readAt ? '' : ' is-unread'}`} key={item.id}>
        <div className="inbox-card-copy"><span className="inbox-kind">{item.kind.replaceAll('_', ' ')}</span><h2>{item.title}</h2><p>{item.body}</p><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></div>
        <div className="inbox-actions"><Link className="secondary-button" to={item.href} onClick={() => { if (!item.readAt) void markRead(item); }}>Open</Link>{!item.readAt && <button className="text-button" type="button" onClick={() => void markRead(item)}>Mark read</button>}</div>
      </article>)}
    </div>}
  </section>;
}
