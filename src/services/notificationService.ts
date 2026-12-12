import { supabaseConfig } from './supabaseConfig.ts';

const SUPABASE_URL = supabaseConfig.getUrl();

function supabaseHeaders(): Record<string, string> {
  return supabaseConfig.getHeaders();
}

export interface SharedNotification {
  id: string;
  eventType: string;
  category: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'SUCCESS';
  title: string;
  body: string;
  payload: Record<string, unknown>;
  sourceType: string | null;
  sourceId: string | null;
  actorUserId: string | null;
  recipientUserId: string | null;
  recipientRoleId: string | null;
  status: 'delivered' | 'failed' | 'pending';
  failureReason: string | null;
  isRead: boolean;
  readAt: string | null;
  dedupeKey: string | null;
  createdAt: string;
  updatedAt: string;
}

export function mapNotificationRow(raw: Record<string, unknown>): SharedNotification {
  const sevRaw = (raw.severity ? String(raw.severity) : 'INFO').toUpperCase();
  const severity: SharedNotification['severity'] =
    sevRaw === 'CRITICAL' || sevRaw === 'ERROR'
      ? 'CRITICAL'
      : sevRaw === 'WARNING'
      ? 'WARNING'
      : sevRaw === 'SUCCESS'
      ? 'SUCCESS'
      : 'INFO';

  return {
    id: String(raw.id || ''),
    eventType: String(raw.event_type || 'SYSTEM_ALERT'),
    category: String(raw.category || 'FINANCIAL'),
    severity,
    title: String(raw.title || 'Notification'),
    body: String(raw.body || ''),
    payload: (raw.payload && typeof raw.payload === 'object' ? raw.payload : {}) as Record<string, unknown>,
    sourceType: raw.source_type ? String(raw.source_type) : null,
    sourceId: raw.source_id ? String(raw.source_id) : null,
    actorUserId: raw.actor_user_id ? String(raw.actor_user_id) : null,
    recipientUserId: raw.recipient_user_id ? String(raw.recipient_user_id) : null,
    recipientRoleId: raw.recipient_role_id ? String(raw.recipient_role_id) : null,
    status: (raw.status as SharedNotification['status']) || 'delivered',
    failureReason: raw.failure_reason ? String(raw.failure_reason) : null,
    isRead: Boolean(raw.is_read),
    readAt: raw.read_at ? String(raw.read_at) : null,
    dedupeKey: raw.dedupe_key ? String(raw.dedupe_key) : null,
    createdAt: String(raw.created_at || new Date().toISOString()),
    updatedAt: String(raw.updated_at || raw.created_at || new Date().toISOString()),
  };
}

/**
 * Dispatches a shared notification to the backend.
 * Uses public.dispatch_notification RPC or inserts into public.notifications.
 * Deduplicates using dedupeKey to prevent alert storms.
 */
export async function dispatchSharedNotification(params: {
  eventType: string;
  title: string;
  body: string;
  payload?: Record<string, unknown>;
  severity?: SharedNotification['severity'];
  category?: string;
  sourceType?: string;
  sourceId?: string;
  dedupeKey?: string;
}): Promise<SharedNotification | null> {
  const dedupeKey = params.dedupeKey || `notif-${params.eventType}-${Date.now()}`;

  // 1. Try public.dispatch_notification RPC
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/dispatch_notification`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({
        p_event_type: params.eventType,
        p_title: params.title,
        p_body: params.body,
        p_payload: params.payload || {},
        p_severity: params.severity || 'INFO',
        p_category: params.category || 'FINANCIAL',
        p_source_type: params.sourceType ?? null,
        p_source_id: params.sourceId ?? null,
        p_dedupe_key: dedupeKey,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      return {
        id: String(data.notification_id || ''),
        eventType: params.eventType,
        category: params.category || 'FINANCIAL',
        severity: params.severity || 'INFO',
        title: params.title,
        body: params.body,
        payload: params.payload || {},
        sourceType: params.sourceType || null,
        sourceId: params.sourceId || null,
        actorUserId: null,
        recipientUserId: null,
        recipientRoleId: null,
        status: 'delivered',
        failureReason: null,
        isRead: false,
        readAt: null,
        dedupeKey,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Proceed to REST insert
  }

  // 2. Direct REST insert to public.notifications
  const payload = {
    event_type: params.eventType,
    category: params.category || 'FINANCIAL',
    severity: params.severity || 'INFO',
    title: params.title,
    body: params.body,
    payload: params.payload || {},
    source_type: params.sourceType ?? null,
    source_id: params.sourceId ?? null,
    dedupe_key: dedupeKey,
    status: 'delivered',
    is_read: false,
  };

  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/notifications`, {
    method: 'POST',
    headers: {
      ...supabaseHeaders(),
      Prefer: 'return=representation',
    },
    body: JSON.stringify(payload),
  });

  if (!insertRes.ok) {
    return null;
  }

  const [row]: Record<string, unknown>[] = await insertRes.json();
  return mapNotificationRow(row);
}

/**
 * Fetch notifications from canonical public.notifications table.
 */
export async function fetchSharedNotifications(params?: {
  limit?: number;
  unreadOnly?: boolean;
}): Promise<SharedNotification[]> {
  const limit = params?.limit || 40;
  let url = `${SUPABASE_URL}/rest/v1/notifications?select=*&order=created_at.desc&limit=${limit}`;
  if (params?.unreadOnly) {
    url += '&is_read=eq.false';
  }

  const res = await fetch(url, { headers: supabaseHeaders() });
  if (!res.ok) {
    return [];
  }

  const rows: Record<string, unknown>[] = await res.json();
  return rows.map(mapNotificationRow);
}

/**
 * Mark a single notification as read.
 */
export async function markNotificationAsRead(id: string): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/notifications?id=eq.${id}`, {
    method: 'PATCH',
    headers: supabaseHeaders(),
    body: JSON.stringify({
      is_read: true,
      read_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  });
  return res.ok;
}

/**
 * Mark all notifications as read.
 */
export async function markAllNotificationsAsRead(): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/notifications?is_read=eq.false`, {
    method: 'PATCH',
    headers: supabaseHeaders(),
    body: JSON.stringify({
      is_read: true,
      read_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }),
  });
  return res.ok;
}

export interface NotificationSubscriptionHandle {
  close: () => void;
}

/**
 * Subscribe to Supabase Realtime Phoenix WebSocket for live `postgres_changes`
 * on `public.notifications`.
 */
export function subscribeToNotifications(options: {
  onNewNotification?: (notification: SharedNotification) => void;
  onChange?: () => void;
  onConnectionChange?: (connected: boolean) => void;
}): NotificationSubscriptionHandle {
  if (typeof WebSocket === 'undefined') {
    return { close: () => undefined };
  }

  let closed = false;
  let socket: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let refCounter = 1;

  const clearTimers = () => {
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connect = () => {
    if (closed) return;
    clearTimers();

    const wsUrl = supabaseConfig.getRealtimeWebSocketUrl();

    try {
      socket = new WebSocket(wsUrl);
    } catch {
      options.onConnectionChange?.(false);
      return;
    }

    socket.onopen = () => {
      if (closed || !socket) return;
      options.onConnectionChange?.(true);

      socket.send(
        JSON.stringify({
          topic: 'realtime:public:notifications',
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { ack: false, self: false },
              presence: { key: '' },
              postgres_changes: [
                {
                  event: '*',
                  schema: 'public',
                  table: 'notifications',
                },
              ],
            },
            access_token: supabaseConfig.getApiKey(),
          },
          ref: String(refCounter++),
        })
      );

      heartbeatTimer = window.setInterval(() => {
        if (socket && socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({
              topic: 'phoenix',
              event: 'heartbeat',
              payload: {},
              ref: String(refCounter++),
            })
          );
        }
      }, 25_000);
    };

    socket.onmessage = (event) => {
      if (closed) return;
      try {
        const msg = JSON.parse(String(event.data || '{}'));
        if (msg.event === 'postgres_changes' && msg.payload?.data?.record) {
          const row = msg.payload.data.record as Record<string, unknown>;
          options.onNewNotification?.(mapNotificationRow(row));
          options.onChange?.();
        } else if (msg.event === 'INSERT' || msg.event === 'UPDATE') {
          options.onChange?.();
        }
      } catch {
        // Ignore
      }
    };

    socket.onclose = () => {
      options.onConnectionChange?.(false);
      clearTimers();
      if (!closed) {
        reconnectTimer = window.setTimeout(connect, 3000);
      }
    };
  };

  connect();

  return {
    close: () => {
      closed = true;
      clearTimers();
      if (socket && socket.readyState <= WebSocket.OPEN) {
        try {
          socket.close();
        } catch {
          // Ignore
        }
      }
      socket = null;
    },
  };
}
