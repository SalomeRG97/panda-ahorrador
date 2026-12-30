import React, { useEffect, useState } from 'react';
import { AuthService } from '../../services/auth.service';
import { useToast } from '../../context/ToastContext';
import { User } from '../../types';
import { ModalPortal } from '../../components/common/ModalPortal';

import { getAvatarUrl } from '../../config/environment';

export const UserManagementPage: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [generatedPasswordModal, setGeneratedPasswordModal] = useState<{
    email: string;
    password: string;
  } | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    username: '',
    email: '',
    role: 'regular' as 'admin' | 'regular' | 'viewer',
    isActive: true,
    password: '',
  });

  const { success, error, confirm } = useToast();

  const loadUsers = () => {
    AuthService.getAdminUsers()
      .then((list) => setUsers(list))
      .catch((err) => error(err.response?.data?.message || 'Error al cargar usuarios'));
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const openCreateModal = () => {
    setIsEditing(false);
    setEditingUserId(null);
    setFormData({ name: '', username: '', email: '', role: 'regular', isActive: true, password: '' });
    setShowModal(true);
  };

  const openEditModal = (user: User) => {
    setIsEditing(true);
    setEditingUserId(user.id);
    setFormData({
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      password: '',
    });
    setShowModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setIsSaving(true);
    try {
      if (isEditing && editingUserId) {
        const { name, username, email, role, isActive } = formData;
        await AuthService.updateAdminUser(editingUserId, { name, username, email, role, isActive });
        success('Usuario actualizado correctamente ✨');
      } else {
        const createdUser = await AuthService.createAdminUser(formData);
        if (createdUser?.temporaryPassword) {
          setGeneratedPasswordModal({
            email: createdUser.email,
            password: createdUser.temporaryPassword,
          });
        }
        success('Usuario creado exitosamente 🌸');
      }
      setShowModal(false);
      loadUsers();
    } catch (err: any) {
      error(err.response?.data?.message || 'Error al guardar usuario');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async (id: number, targetStatus: boolean) => {
    const actionText = targetStatus ? 'reactivar' : 'desactivar';
    const confirmed = await confirm(`¿Estás seguro de ${actionText} este usuario?`);
    if (!confirmed) return;

    try {
      await AuthService.toggleAdminUserStatus(id, targetStatus);
      success(`Usuario ${targetStatus ? 'activado' : 'desactivado'}`);
      loadUsers();
    } catch (err: any) {
      error(err.response?.data?.message || `Error al ${actionText}`);
    }
  };

  return (
    <div className="admin-container animate-fade-in-up">
      <div className="header-section">
        <h1 className="chinese-title">用户管理</h1>
        <h2>Gestión de Usuarios (Admin)</h2>
        <p className="subtitle">Administra los usuarios del sistema, asigna roles y gestiona el estado de activación 🛡️</p>
      </div>

      <div className="actions-bar">
        <button onClick={openCreateModal} className="btn-pastel btn-primary-pastel">
          <i className="fa-solid fa-user-plus"></i> Crear Nuevo Usuario
        </button>
      </div>

      {/* TABLA DE USUARIOS */}
      <div className="card-pastel table-card">
        <div className="table-responsive">
          <table className="users-table">
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Email</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Fecha Registro</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="user-cell">
                    <img src={getAvatarUrl(u.avatarUrl)} alt="Avatar" className="table-avatar" />
                    <div className="user-info">
                      <span className="user-name">{u.name}</span>
                      <span className="user-username">@{u.username}</span>
                    </div>
                  </td>
                  <td>{u.email}</td>
                  <td>
                    <span className={`role-badge role-${u.role}`}>
                      {u.role?.toUpperCase()}
                    </span>
                  </td>
                  <td>
                    <span className={`status-badge ${u.isActive ? 'active' : 'inactive'}`}>
                      {u.isActive ? '🟢 Activo' : '🔴 Inactivo'}
                    </span>
                  </td>
                  <td>{u.createdAt ? u.createdAt.substring(0, 10) : ''}</td>
                  <td className="actions-cell">
                    <button onClick={() => openEditModal(u)} className="btn-icon btn-edit" title="Editar datos y rol">
                      <i className="fa-solid fa-pen-to-square"></i>
                    </button>
                    {u.isActive ? (
                      <button onClick={() => handleToggleStatus(u.id, false)} className="btn-icon btn-delete" title="Desactivar usuario">
                        <i className="fa-solid fa-user-slash"></i>
                      </button>
                    ) : (
                      <button onClick={() => handleToggleStatus(u.id, true)} className="btn-icon btn-activate" title="Reactivar usuario">
                        <i className="fa-solid fa-user-check"></i>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL DE CREAR / EDITAR USUARIO */}
      {showModal && (
        <ModalPortal isOpen={showModal} onClose={() => setShowModal(false)}>
          <div className="modal-overlay" onClick={() => setShowModal(false)}>
            <div
              className="modal-card card-pastel"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-user-modal-title"
            >
              <div className="modal-header">
                <h3 id="admin-user-modal-title">
                  <i className={`fa-solid ${isEditing ? 'fa-user-pen' : 'fa-user-plus'}`}></i>{' '}
                  {isEditing ? 'Editar Usuario' : 'Crear Usuario'}
                </h3>
                <button type="button" onClick={() => setShowModal(false)} className="close-btn" aria-label="Cerrar">&times;</button>
              </div>

              <form onSubmit={handleSaveUser}>
                <div className="modal-body">
                  <div className="form-group">
                    <label htmlFor="modalName">Nombre Completo</label>
                    <input
                      type="text"
                      id="modalName"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      className="form-control"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="modalUsername">Nombre de Usuario</label>
                    <input
                      type="text"
                      id="modalUsername"
                      value={formData.username}
                      onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                      required
                      className="form-control"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="modalEmail">Correo Electrónico</label>
                    <input
                      type="email"
                      id="modalEmail"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      required
                      className="form-control"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="modalRole">Rol del Usuario</label>
                    <select
                      id="modalRole"
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value as any })}
                      required
                      className="form-control"
                    >
                      <option value="regular">REGULAR (Gestión de sus propios gastos)</option>
                      <option value="viewer">VIEWER (Solo lectura de gastos compartidos)</option>
                      <option value="admin">ADMIN (Administrador del sistema)</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label htmlFor="modalStatus">Estado de la cuenta</label>
                    <select
                      id="modalStatus"
                      value={formData.isActive ? 'true' : 'false'}
                      onChange={(e) => setFormData({ ...formData, isActive: e.target.value === 'true' })}
                      required
                      className="form-control"
                    >
                      <option value="true">Activo</option>
                      <option value="false">Inactivo</option>
                    </select>
                  </div>

                  {!isEditing && (
                    <div className="form-group">
                      <label htmlFor="modalPassword">Contraseña Inicial (Opcional)</label>
                      <input
                        type="password"
                        id="modalPassword"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Vacío = se genera una aleatoria de 16 caracteres"
                        className="form-control"
                      />
                    </div>
                  )}
                </div>

                <div className="modal-footer">
                  <button type="button" onClick={() => setShowModal(false)} className="btn-pastel btn-secondary-pastel" disabled={isSaving}>
                    Cancelar
                  </button>
                  <button type="submit" className="btn-pastel btn-primary-pastel" disabled={isSaving}>
                    {isSaving ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}

      {generatedPasswordModal && (
        <ModalPortal isOpen={!!generatedPasswordModal}>
          <div className="modal-overlay" onClick={() => setGeneratedPasswordModal(null)}>
            <div className="modal-card card-pastel" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>
                  <i className="fa-solid fa-key"></i> Contraseña Temporal Generada
                </h3>
                <button onClick={() => setGeneratedPasswordModal(null)} className="close-btn">&times;</button>
              </div>
              <div className="modal-body">
                <p style={{ fontSize: '0.9rem', marginBottom: '12px' }}>
                  Se generó una contraseña temporal única para <strong>{generatedPasswordModal.email}</strong>.
                  Esta contraseña <strong>solo se muestra una vez</strong> y el usuario deberá cambiarla en su primer inicio de sesión:
                </p>
                <div
                  style={{
                    padding: '12px 16px',
                    background: '#FFF0F4',
                    border: '1.5px dashed #D4566A',
                    borderRadius: '10px',
                    fontFamily: 'monospace',
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    textAlign: 'center',
                    userSelect: 'all',
                  }}
                >
                  {generatedPasswordModal.password}
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  onClick={() => setGeneratedPasswordModal(null)}
                  className="btn-pastel btn-primary-pastel"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      <style>{`
        .admin-container { max-width: 1100px; margin: 0 auto; padding: 24px 16px; }
        .header-section { text-align: center; margin-bottom: 24px; }
        .chinese-title { font-size: 2rem; color: var(--accent-red); margin: 0; }
        .admin-container h2 { font-size: 1.5rem; color: var(--text-dark); }
        .subtitle { font-size: 0.9rem; color: var(--text-muted); }
        .actions-bar { display: flex; justify-content: flex-end; margin-bottom: 16px; }
        .table-card { padding: 16px; }
        .users-table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
        .users-table th, .users-table td { padding: 12px 14px; text-align: left; border-bottom: 1px solid #FFF0F4; }
        .users-table th { color: var(--accent-red); font-weight: 700; background-color: #FFF0F4; }
        .user-cell { display: flex; align-items: center; gap: 10px; }
        .table-avatar { width: 38px; height: 38px; border-radius: 50%; object-fit: cover; border: 2px solid #F4A6C1; }
        .user-info { display: flex; flex-direction: column; }
        .user-name { font-weight: 600; color: var(--text-dark); }
        .user-username { font-size: 0.78rem; color: var(--text-muted); }
        .role-badge { display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 0.75rem; font-weight: 700; }
        .role-admin { background-color: #FFE5A0; color: #7A5200; }
        .role-regular { background-color: #F4A6C1; color: white; }
        .role-viewer { background-color: #A8D8EA; color: #1E4E63; }
        .status-badge { display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 0.75rem; font-weight: 600; }
        .status-badge.active { background-color: #E8F5E9; color: #2E7D32; }
        .status-badge.inactive { background-color: #FFEBEE; color: #C62828; }
        .actions-cell { display: flex; gap: 8px; }
        .btn-icon { border: none; background: none; font-size: 1rem; cursor: pointer; padding: 6px 8px; border-radius: 8px; transition: all 0.2s ease; }
        .btn-edit { color: #2196F3; }
        .btn-edit:hover { background-color: #E3F2FD; }
        .btn-delete { color: #E53935; }
        .btn-delete:hover { background-color: #FFEBEE; }
        .btn-activate { color: #43A047; }
        .btn-activate:hover { background-color: #E8F5E9; }
        .close-btn { background: none; border: none; font-size: 1.8rem; cursor: pointer; color: #888; }
        .form-group { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; }
        .form-group label { font-size: 0.85rem; font-weight: 600; }
        .form-control { padding: 10px 12px; border-radius: var(--radius-md); border: 1.5px solid #F4A6C1; background-color: #FFF0F4; font-family: var(--font-body); font-size: 0.9rem; }
        @media (max-width: 600px) {
          .admin-container { padding: 16px 10px; }
          .actions-bar { justify-content: center; }
          .users-table th, .users-table td { padding: 8px; font-size: 0.8rem; }
        }
      `}</style>
    </div>
  );
};
