import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext.jsx';
import { studioApi } from '../api/studio.js';

const SocketContext = createContext(null);

function resolveSocketUrl() {
  if (import.meta.env.VITE_SOCKET_URL) {
    return import.meta.env.VITE_SOCKET_URL;
  }
  return window.location.origin;
}

export function SocketProvider({ children }) {
  const { token, isAuthenticated, user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const socketRef = useRef(null);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated || !user?.onboardingCompleted) {
      setUnreadTotal(0);
      return;
    }
    try {
      const data = await studioApi.getConversations();
      const total = (data.conversations || []).reduce(
        (sum, conv) => sum + Number(conv.unreadCount || 0),
        0
      );
      setUnreadTotal(total);
    } catch {
      // Non-fatal background unread badge sync
    }
  }, [isAuthenticated, user?.onboardingCompleted]);

  useEffect(() => {
    if (!isAuthenticated || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setConnected(false);
      setUnreadTotal(0);
      return;
    }

    const instance = io(resolveSocketUrl(), {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    socketRef.current = instance;
    setSocket(instance);

    instance.on('connect', () => {
      setConnected(true);
      refreshUnreadCount();
    });

    instance.on('disconnect', () => {
      setConnected(false);
    });

    instance.on('inbox:update', () => {
      refreshUnreadCount();
    });

    refreshUnreadCount();

    return () => {
      instance.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
    };
  }, [isAuthenticated, token, refreshUnreadCount]);

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        unreadTotal,
        setUnreadTotal,
        refreshUnreadCount,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used inside a SocketProvider');
  }
  return ctx;
}
