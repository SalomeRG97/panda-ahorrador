import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, LoginRequest, RegisterRequest, AuthResponse, SharedOwner } from '../types';
import { AuthService } from '../services/auth.service';
import { setAccessToken, setViewAsUserId, registerAuthCallbacks } from '../services/api';

interface AuthContextType {
  currentUser: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  userRole: string | null;
  canEdit: boolean;
  isReadOnly: boolean;
  viewAsOwnerId: number | null;
  setViewAsOwnerId: (ownerId: number | null) => void;
  sharedOwners: SharedOwner[];
  activeOwner: SharedOwner | null;
  refreshSharedOwners: () => Promise<void>;
  login: (credentials: LoginRequest) => Promise<AuthResponse>;
  register: (data: RegisterRequest) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  updateUser: (user: User) => void;
  hasRole: (...roles: string[]) => boolean;
  reloadProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [viewAsOwnerId, setViewAsOwnerIdState] = useState<number | null>(null);
  const [sharedOwners, setSharedOwners] = useState<SharedOwner[]>([]);

  const isAuthenticated = !!currentUser;
  const userRole = currentUser?.role || null;
  const isViewerRole = userRole === 'viewer';
  const isViewingAnotherUser = Boolean(viewAsOwnerId && currentUser && viewAsOwnerId !== currentUser.id);
  const canEdit = Boolean(currentUser && !isViewerRole && !isViewingAnotherUser);
  const isReadOnly = !canEdit;

  const setViewAsOwnerId = useCallback((ownerId: number | null) => {
    const normalized = ownerId && ownerId > 0 ? ownerId : null;
    setViewAsUserId(normalized);
    setViewAsOwnerIdState(normalized);
  }, []);

  const clearLocalSession = useCallback(() => {
    setAccessToken(null);
    setViewAsUserId(null);
    setViewAsOwnerIdState(null);
    setSharedOwners([]);
    localStorage.removeItem('panda_user');
    setCurrentUser(null);
  }, []);

  const refreshSharedOwners = useCallback(async () => {
    try {
      const owners = await AuthService.getSharedOwners();
      setSharedOwners(owners || []);
      if (owners && owners.length > 0) {
        setViewAsOwnerIdState((prev) => {
          const exists = prev && owners.some((o) => o.owner_id === prev);
          const selected = exists ? prev : owners[0].owner_id;
          setViewAsUserId(selected);
          return selected;
        });
      } else {
        setViewAsUserId(null);
        setViewAsOwnerIdState(null);
      }
    } catch {
      setSharedOwners([]);
    }
  }, []);

  const handleAuthSuccess = useCallback(
    (data: { accessToken: string; user: User; mustChangePassword?: boolean }) => {
      const normalizedUser: User = {
        ...data.user,
        mustChangePassword: Boolean(data.mustChangePassword ?? data.user?.mustChangePassword),
      };
      setAccessToken(data.accessToken);
      localStorage.removeItem('panda_user');
      setCurrentUser(normalizedUser);
    },
    []
  );

  useEffect(() => {
    registerAuthCallbacks({
      onRefresh: ({ accessToken, user }) => {
        setAccessToken(accessToken);
        setCurrentUser(user);
      },
      onFailure: () => {
        clearLocalSession();
      },
    });
  }, [clearLocalSession]);

  // Cargar propietarios compartidos automáticamente cuando inicia sesión un viewer
  useEffect(() => {
    if (currentUser && currentUser.role === 'viewer' && !currentUser.mustChangePassword) {
      refreshSharedOwners();
    } else if (!currentUser || currentUser.role === 'regular') {
      setSharedOwners([]);
      setViewAsOwnerId(null);
    }
  }, [currentUser?.id, currentUser?.role, currentUser?.mustChangePassword, refreshSharedOwners, setViewAsOwnerId]);

  // Al cargar la app, intenta recuperar la sesión desde la cookie httpOnly (/auth/refresh)
  useEffect(() => {
    let isMounted = true;
    localStorage.removeItem('panda_user');

    const initSession = async () => {
      try {
        const data = await AuthService.refreshToken();
        if (isMounted) {
          handleAuthSuccess(data);
        }
      } catch {
        if (isMounted) {
          clearLocalSession();
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    initSession();

    return () => {
      isMounted = false;
    };
  }, [handleAuthSuccess, clearLocalSession]);

  const login = async (credentials: LoginRequest): Promise<AuthResponse> => {
    const data = await AuthService.login(credentials);
    handleAuthSuccess(data);
    return data;
  };

  const register = async (data: RegisterRequest): Promise<AuthResponse> => {
    const resData = await AuthService.register(data);
    handleAuthSuccess(resData);
    return resData;
  };

  const logout = useCallback(async () => {
    try {
      await AuthService.logout();
    } catch {
      // Ignorar errores de red al cerrar sesión para limpiar siempre el cliente
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  const logoutAll = useCallback(async () => {
    try {
      await AuthService.logoutAll();
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  const updateUser = (user: User) => {
    setCurrentUser(user);
  };

  const reloadProfile = async () => {
    try {
      const user = await AuthService.getProfile();
      updateUser(user);
    } catch (err) {
      console.error('Error al recargar perfil:', err);
    }
  };

  const hasRole = (...roles: string[]): boolean => {
    if (!currentUser) return false;
    return roles.includes(currentUser.role);
  };

  const activeOwner =
    sharedOwners.find((o) => o.owner_id === viewAsOwnerId) ||
    (sharedOwners.length > 0 && isViewerRole ? sharedOwners[0] : null);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated,
        isLoading,
        userRole,
        canEdit,
        isReadOnly,
        viewAsOwnerId,
        setViewAsOwnerId,
        sharedOwners,
        activeOwner,
        refreshSharedOwners,
        login,
        register,
        logout,
        logoutAll,
        updateUser,
        hasRole,
        reloadProfile,
      }}
    >
      {isLoading ? (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            background: '#FFF8FA',
            color: '#D4566A',
            fontFamily: 'Comfortaa, cursive',
          }}
        >
          <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '2rem' }}></i>
          <span>Recuperando sesión del Panda Ahorrador... 🌸</span>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  }
  return context;
};
