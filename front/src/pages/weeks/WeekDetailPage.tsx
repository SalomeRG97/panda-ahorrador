import React, { useEffect, useState, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ApiService } from '../../services/api.service';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Category, BudgetExpense, ExtraExpense, CategoryWeekTotal, PaymentMethodWeekTotal, Week, RecurrenceScope } from '../../types';
import { formatCurrency, getBogotaTodayISO, notifyExpensesChanged } from '../../utils/formatters';
import { PaymentMethodSelect } from '../../components/PaymentMethodSelect';
import { RecurrenceScopeModal } from '../../components/common/RecurrenceScopeModal';
import { ModalPortal } from '../../components/common/ModalPortal';
import { CategoryIcon } from '../../components/common/CategoryIcon';

interface AmountInputProps {
  value: number | string | undefined | null;
  onSave: (val: number | null) => void;
  allowNull?: boolean;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}

const AmountInputCell: React.FC<AmountInputProps> = ({
  value,
  onSave,
  allowNull = false,
  disabled = false,
  className = 'table-input input-real-value',
  placeholder = '$ 0',
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [text, setText] = useState('');

  const numericValue =
    value === null || value === undefined || value === '' ? null : Number(value);

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    if (disabled) return;
    setIsFocused(true);
    const rawVal =
      numericValue !== null && Number.isFinite(numericValue) && (allowNull || numericValue > 0)
        ? String(numericValue)
        : '';
    setText(rawVal);
    setTimeout(() => e.target.select(), 10);
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (disabled) return;
    const cleaned = text.trim().replace(/[^0-9.]/g, '');
    if (cleaned === '') {
      const nextEmpty = allowNull ? null : 0;
      const currentComparable = allowNull ? numericValue : numericValue ?? 0;
      if (nextEmpty !== currentComparable) {
        onSave(nextEmpty);
      }
      return;
    }

    const parsed = parseFloat(cleaned);
    const nextNum = Number.isFinite(parsed) ? parsed : 0;
    const currentComparable = allowNull ? numericValue : numericValue ?? 0;
    if (nextNum !== currentComparable) {
      onSave(nextNum);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      (e.target as HTMLInputElement).blur();
    }
  };

  const displayValue =
    numericValue !== null && Number.isFinite(numericValue) && (allowNull || numericValue > 0)
      ? formatCurrency(numericValue)
      : '';

  return (
    <input
      type="text"
      inputMode="numeric"
      value={isFocused ? text : displayValue}
      onChange={(e) => setText(e.target.value)}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      disabled={disabled}
      className={className}
      placeholder={placeholder}
    />
  );
};

function toEditableBudgetPayload(b: Partial<BudgetExpense>): Partial<BudgetExpense> {
  return {
    category_id: b.category_id,
    date: b.date ? String(b.date).slice(0, 10) : undefined,
    concept: b.concept,
    budget_amount: b.budget_amount !== undefined ? Number(b.budget_amount) : undefined,
    real_amount:
      b.real_amount === null
        ? null
        : b.real_amount !== undefined
          ? Number(b.real_amount)
          : undefined,
    payment_method: b.payment_method,
  };
}

function toEditableExtraPayload(ext: Partial<ExtraExpense>): Partial<ExtraExpense> {
  return {
    category_id: ext.category_id,
    date: ext.date ? String(ext.date).slice(0, 10) : undefined,
    concept: ext.concept,
    amount: ext.amount !== undefined ? Number(ext.amount) : undefined,
    payment_method: ext.payment_method,
  };
}

export const WeekDetailPage: React.FC = () => {
  const { yearId, monthId, weekId } = useParams<{ yearId: string; monthId: string; weekId: string }>();
  const { canEdit, viewAsOwnerId } = useAuth();

  const yId = parseInt(yearId || '0', 10);
  const mId = parseInt(monthId || '0', 10);
  const wId = parseInt(weekId || '0', 10);

  const [weekData, setWeekData] = useState<{
    week: Week;
    budgetExpenses: BudgetExpense[];
    extraExpenses: ExtraExpense[];
    categoryTotals: CategoryWeekTotal[];
    paymentMethodTotals: PaymentMethodWeekTotal[];
  } | null>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [prevWeekId, setPrevWeekId] = useState<number | null>(null);
  const [nextWeekId, setNextWeekId] = useState<number | null>(null);

  const [showExtraModal, setShowExtraModal] = useState(false);
  const [savingExtra, setSavingExtra] = useState(false);
  const [newExtra, setNewExtra] = useState<Partial<ExtraExpense>>({ amount: 0, concept: '', payment_method: '' });
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);

  const [editingBudgetExpense, setEditingBudgetExpense] = useState<BudgetExpense | null>(null);
  const [showEditBudgetModal, setShowEditBudgetModal] = useState(false);
  const [savingBudgetModal, setSavingBudgetModal] = useState(false);
  const [recurrenceModal, setRecurrenceModal] = useState<{
    isOpen: boolean;
    action: 'edit' | 'delete';
    expense?: BudgetExpense;
    pendingUpdateData?: Partial<BudgetExpense>;
  }>({
    isOpen: false,
    action: 'delete',
  });

  const { success, error, warning, confirm } = useToast();

  const budgetUpdateDebounceRef = useRef<{ [id: number]: ReturnType<typeof setTimeout> }>({});
  const extraUpdateDebounceRef = useRef<{ [id: number]: ReturnType<typeof setTimeout> }>({});

  const currentWeekRef = useRef<number>(wId);
  currentWeekRef.current = wId;

  useEffect(() => {
    return () => {
      Object.values(budgetUpdateDebounceRef.current).forEach(clearTimeout);
      Object.values(extraUpdateDebounceRef.current).forEach(clearTimeout);
    };
  }, []);

  useEffect(() => {
    ApiService.getCategories().then(setCategories).catch(console.error);
    ApiService.getPaymentMethods()
      .then((pms) => setPaymentMethods(pms.map((p) => p.name)))
      .catch(console.error);
  }, [viewAsOwnerId]);

  const loadWeekData = () => {
    if (!wId) return;
    const requestedWeek = wId;

    ApiService.getWeekDetail(requestedWeek)
      .then((data) => {
        if (currentWeekRef.current !== requestedWeek) return;
        setWeekData(data);
      })
      .catch((err) => {
        if (currentWeekRef.current !== requestedWeek) return;
        error(err.response?.data?.message || 'Error al cargar detalle de la semana');
      });

    if (mId) {
      ApiService.getWeeksByMonth(mId)
        .then((weeks) => {
          if (currentWeekRef.current !== requestedWeek) return;
          const idx = weeks.findIndex((w) => w.id === requestedWeek);
          if (idx !== -1) {
            setPrevWeekId(idx > 0 ? weeks[idx - 1].id : null);
            setNextWeekId(idx < weeks.length - 1 ? weeks[idx + 1].id : null);
          }
        })
        .catch(console.error);
    }
  };

  useEffect(() => {
    setWeekData(null);
    setPrevWeekId(null);
    setNextWeekId(null);
    loadWeekData();
  }, [wId, mId, viewAsOwnerId]);

  const queueBudgetUpdate = (b: BudgetExpense) => {
    if (!canEdit || !b.id) return;
    if (!b.concept || !b.concept.trim()) return;
    if (budgetUpdateDebounceRef.current[b.id]) {
      clearTimeout(budgetUpdateDebounceRef.current[b.id]);
    }
    budgetUpdateDebounceRef.current[b.id] = setTimeout(async () => {
      try {
        await ApiService.updateBudgetExpense(b.id!, toEditableBudgetPayload(b));
        notifyExpensesChanged();
        loadWeekData();
      } catch (err: any) {
        error(err.response?.data?.message || 'No se pudo actualizar el gasto presupuestado');
        loadWeekData();
      }
    }, 500);
  };

  const queueExtraUpdate = (ext: ExtraExpense) => {
    if (!canEdit || !ext.id) return;
    if (!ext.concept || !ext.concept.trim()) return;
    if (extraUpdateDebounceRef.current[ext.id]) {
      clearTimeout(extraUpdateDebounceRef.current[ext.id]);
    }
    extraUpdateDebounceRef.current[ext.id] = setTimeout(async () => {
      try {
        await ApiService.updateExtraExpense(ext.id!, toEditableExtraPayload(ext));
        loadWeekData();
      } catch (err: any) {
        error(err.response?.data?.message || 'No se pudo actualizar el gasto extra');
        loadWeekData();
      }
    }, 500);
  };

  const deleteBudgetRow = async (b: BudgetExpense) => {
    if (!canEdit) return;
    if (b.recurrence_id) {
      setRecurrenceModal({
        isOpen: true,
        action: 'delete',
        expense: b,
      });
      return;
    }

    const confirmed = await confirm('¿Deseas eliminar este gasto presupuestado?');
    if (!confirmed) return;
    await executeDeleteBudgetRow(b.id!, 'single');
  };

  const executeDeleteBudgetRow = async (id: number, scope: RecurrenceScope) => {
    if (budgetUpdateDebounceRef.current[id]) {
      clearTimeout(budgetUpdateDebounceRef.current[id]);
      delete budgetUpdateDebounceRef.current[id];
    }

    try {
      await ApiService.deleteBudgetExpense(id, scope);
      if (scope === 'all') {
        success('Toda la serie recurrente ha sido eliminada 🌸');
      } else if (scope === 'future') {
        success('Gasto y repeticiones futuras eliminadas');
      } else {
        success('Gasto presupuestado eliminado');
      }
      setRecurrenceModal((prev) => ({ ...prev, isOpen: false }));
      notifyExpensesChanged();
      loadWeekData();
    } catch (err: any) {
      error(err.response?.data?.message || 'Error al eliminar gasto');
    }
  };

  const openEditBudgetModal = (b: BudgetExpense) => {
    if (!canEdit) return;
    setEditingBudgetExpense({
      ...b,
      date: b.date ? String(b.date).slice(0, 10) : '',
    });
    setShowEditBudgetModal(true);
  };

  const handleSaveEditedBudget = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canEdit || savingBudgetModal || !editingBudgetExpense || !editingBudgetExpense.id) return;
    if (!editingBudgetExpense.concept?.trim() || !(Number(editingBudgetExpense.budget_amount) > 0)) {
      warning('Por favor ingresa concepto y monto presupuestado mayor a 0');
      return;
    }

    if (editingBudgetExpense.recurrence_id) {
      setRecurrenceModal({
        isOpen: true,
        action: 'edit',
        expense: editingBudgetExpense,
        pendingUpdateData: toEditableBudgetPayload(editingBudgetExpense),
      });
      return;
    }

    await executeSaveEditedBudget(editingBudgetExpense.id, toEditableBudgetPayload(editingBudgetExpense), 'single');
  };

  const executeSaveEditedBudget = async (id: number, data: Partial<BudgetExpense>, scope: RecurrenceScope) => {
    setSavingBudgetModal(true);
    try {
      await ApiService.updateBudgetExpense(id, data, scope);
      if (scope === 'all') {
        success('Todas las repeticiones fueron actualizadas 🌸');
      } else if (scope === 'future') {
        success('Repeticiones futuras actualizadas 🌸');
      } else {
        success('Gasto presupuestado actualizado 🌸');
      }
      setShowEditBudgetModal(false);
      setEditingBudgetExpense(null);
      setRecurrenceModal((prev) => ({ ...prev, isOpen: false }));
      notifyExpensesChanged();
      loadWeekData();
    } catch (err: any) {
      error(err.response?.data?.message || 'Error al actualizar gasto presupuestado');
    } finally {
      setSavingBudgetModal(false);
    }
  };

  const handleRecurrenceScopeSelect = (scope: RecurrenceScope) => {
    if (recurrenceModal.action === 'edit' && recurrenceModal.expense?.id && recurrenceModal.pendingUpdateData) {
      executeSaveEditedBudget(recurrenceModal.expense.id, recurrenceModal.pendingUpdateData, scope);
    } else if (recurrenceModal.action === 'delete' && recurrenceModal.expense?.id) {
      executeDeleteBudgetRow(recurrenceModal.expense.id, scope);
    }
  };

  const deleteExtraRow = async (id: number) => {
    if (!canEdit) return;
    const confirmed = await confirm('¿Deseas eliminar este gasto extra?');
    if (!confirmed) return;

    if (extraUpdateDebounceRef.current[id]) {
      clearTimeout(extraUpdateDebounceRef.current[id]);
      delete extraUpdateDebounceRef.current[id];
    }

    try {
      await ApiService.deleteExtraExpense(id);
      success('Gasto extra eliminado');
      loadWeekData();
    } catch (err: any) {
      error(err.response?.data?.message || 'Error al eliminar gasto extra');
    }
  };

  const openExtraModal = () => {
    if (!canEdit) return;
    const today = getBogotaTodayISO();
    const wkStart = weekData?.week?.start_date ? String(weekData.week.start_date).slice(0, 10) : today;
    const wkEnd = weekData?.week?.end_date ? String(weekData.week.end_date).slice(0, 10) : today;
    const defaultDate = today >= wkStart && today <= wkEnd ? today : wkStart;

    setNewExtra({
      month_id: mId,
      week_id: wId,
      category_id: categories[0]?.id || 1,
      date: defaultDate,
      concept: '',
      amount: 0,
      payment_method: '',
    });
    setShowExtraModal(true);
  };

  const saveExtraExpense = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canEdit || savingExtra) return;
    if (!newExtra.concept?.trim() || !(Number(newExtra.amount) > 0)) {
      warning('Por favor ingresa concepto y un monto mayor a 0');
      return;
    }
    setSavingExtra(true);
    try {
      await ApiService.createExtraExpense(newExtra as ExtraExpense);
      success('Gasto extra registrado 🌸');
      setShowExtraModal(false);
      loadWeekData();
    } catch (err: any) {
      error(err.response?.data?.message || 'Error al crear gasto extra');
    } finally {
      setSavingExtra(false);
    }
  };

  if (!weekData) {
    return (
      <div className="week-container animate-fade-in-up" style={{ textAlign: 'center', paddingTop: '50px' }}>
        <p><i className="fa-solid fa-spinner fa-spin"></i> Cargando detalle de la semana...</p>
      </div>
    );
  }

  return (
    <div className="week-container animate-fade-in-up">
      {/* HEADER */}
      <div className="week-header card-pastel">
        <div>
          <span className="chinese-title">周度详情 — Detalle de Semana</span>
          <h1>
            Semana {weekData.week.week_number} ({weekData.week.start_date} al {weekData.week.end_date})
          </h1>
        </div>
        <div className="header-nav-actions">
          {prevWeekId && (
            <Link to={`/years/${yId}/months/${mId}/weeks/${prevWeekId}`} className="btn-pastel btn-secondary-pastel btn-nav">
              <i className="fa-solid fa-chevron-left"></i> Semana anterior
            </Link>
          )}
          <Link to={`/years/${yId}/months/${mId}`} className="btn-pastel btn-secondary-pastel">
            <i className="fa-solid fa-calendar-days"></i> Agenda del Mes
          </Link>
          {nextWeekId && (
            <Link to={`/years/${yId}/months/${mId}/weeks/${nextWeekId}`} className="btn-pastel btn-secondary-pastel btn-nav">
              Semana siguiente <i className="fa-solid fa-chevron-right"></i>
            </Link>
          )}
        </div>
      </div>

      {/* SECCIÓN 1: GASTOS PRESUPUESTADOS (DEL CALENDARIO) */}
      <section className="card-pastel section-box">
        <div className="section-header">
          <div>
            <h2>Gastos Presupuestados en Calendario</h2>
            <p className="subtitle">
              Registra el <strong>Valor Real</strong> de lo gastado en cada elemento presupuestado.
            </p>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Categoría</th>
                <th>Fecha</th>
                <th>Concepto</th>
                <th>Medio de Pago</th>
                  <th>Presupuestado</th>
                  <th>Valor Real Gastado</th>
                  {canEdit && <th>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {weekData.budgetExpenses?.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <select
                        value={b.category_id}
                        disabled={!canEdit}
                        onChange={(e) => {
                          const catId = parseInt(e.target.value, 10);
                          const updated = { ...b, category_id: catId };
                          setWeekData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  budgetExpenses: prev.budgetExpenses.map((row) => (row.id === b.id ? updated : row)),
                                }
                              : null
                          );
                          queueBudgetUpdate(updated);
                        }}
                        className="table-select"
                        style={{ borderLeftColor: b.category_color }}
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.icon?.startsWith('fa-') ? '🏷️' : c.icon} {c.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        type="date"
                        value={b.date ? String(b.date).slice(0, 10) : ''}
                        disabled={!canEdit}
                        onChange={(e) => {
                          const updated = { ...b, date: e.target.value };
                          setWeekData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  budgetExpenses: prev.budgetExpenses.map((row) => (row.id === b.id ? updated : row)),
                                }
                              : null
                          );
                          queueBudgetUpdate(updated);
                        }}
                        className="table-input"
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        {b.recurrence_id && <span title="Gasto recurrente" style={{ fontSize: '0.9rem' }}>🔁</span>}
                        <input
                          type="text"
                          value={b.concept || ''}
                          disabled={!canEdit}
                          onChange={(e) => {
                            const updated = { ...b, concept: e.target.value };
                            setWeekData((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    budgetExpenses: prev.budgetExpenses.map((row) => (row.id === b.id ? updated : row)),
                                  }
                                : null
                            );
                            queueBudgetUpdate(updated);
                          }}
                          className="table-input"
                        />
                      </div>
                    </td>
                    <td>
                      {canEdit ? (
                        <PaymentMethodSelect
                          value={b.payment_method || ''}
                          methods={paymentMethods}
                          onChange={(pm) => {
                            const updated = { ...b, payment_method: pm };
                            setWeekData((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    budgetExpenses: prev.budgetExpenses.map((row) => (row.id === b.id ? updated : row)),
                                  }
                                : null
                            );
                            queueBudgetUpdate(updated);
                          }}
                          className="table-input"
                        />
                      ) : (
                        <span>{b.payment_method || 'Sin especificar'}</span>
                      )}
                    </td>
                    <td className="font-bold">{formatCurrency(b.budget_amount)}</td>
                    <td>
                      <AmountInputCell
                        value={b.real_amount}
                        allowNull
                        disabled={!canEdit}
                        onSave={async (val) => {
                          const updated = { ...b, real_amount: val };
                          setWeekData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  budgetExpenses: prev.budgetExpenses.map((row) => (row.id === b.id ? updated : row)),
                                }
                              : null
                          );
                          try {
                            await ApiService.updateBudgetExpense(b.id!, { real_amount: val });
                            notifyExpensesChanged();
                            loadWeekData();
                          } catch (err: any) {
                            error(err.response?.data?.message || 'Error al guardar el valor real');
                            loadWeekData();
                          }
                        }}
                        className="table-input input-real-value"
                        placeholder="Pendiente"
                      />
                    </td>
                    {canEdit && (
                      <td>
                        <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                          <button
                            onClick={() => openEditBudgetModal(b)}
                            className="btn-icon-secondary"
                            style={{
                              background: '#FFF0F4',
                              border: '1px solid #F4A6C1',
                              color: '#D4566A',
                              width: '32px',
                              height: '32px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.88rem',
                              transition: 'all 0.2s ease',
                            }}
                            title={b.recurrence_id ? 'Editar (gasto recurrente)' : 'Editar'}
                          >
                            <i className="fa-solid fa-pen"></i>
                          </button>
                          <button
                            onClick={() => deleteBudgetRow(b)}
                            className="btn-icon-danger"
                            title={b.recurrence_id ? 'Eliminar (gasto recurrente)' : 'Eliminar'}
                          >
                            <i className="fa-solid fa-trash"></i>
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {(!weekData.budgetExpenses || weekData.budgetExpenses.length === 0) && (
                  <tr>
                    <td colSpan={canEdit ? 7 : 6} className="text-center">
                      No hay gastos presupuestados para esta semana desde el calendario.
                    </td>
                  </tr>
                )}
              </tbody>
          </table>
        </div>
      </section>

      {/* SECCIÓN 2: GASTOS EXTRA (NO PRESUPUESTADOS) */}
      <section className="card-pastel section-box">
        <div className="section-header">
          <div>
            <h2>Gastos No Presupuestados (Extra)</h2>
            <p className="subtitle">Agrega compras o imprevistos no planificados durante la semana.</p>
          </div>
          {canEdit && (
            <button onClick={openExtraModal} className="btn-pastel btn-primary-pastel">
              <i className="fa-solid fa-plus"></i> Agregar Gasto Extra
            </button>
          )}
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Categoría</th>
                <th>Fecha</th>
                <th>Concepto</th>
                <th>Medio de Pago</th>
                <th>Valor Gastado</th>
                {canEdit && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {weekData.extraExpenses?.map((ext) => (
                <tr key={ext.id}>
                  <td>
                    <select
                      value={ext.category_id}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const catId = parseInt(e.target.value, 10);
                        const updated = { ...ext, category_id: catId };
                        setWeekData((prev) =>
                          prev
                            ? {
                                ...prev,
                                extraExpenses: prev.extraExpenses.map((row) => (row.id === ext.id ? updated : row)),
                              }
                            : null
                        );
                        queueExtraUpdate(updated);
                      }}
                      className="table-select"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.icon?.startsWith('fa-') ? '🏷️' : c.icon} {c.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="date"
                      value={ext.date ? String(ext.date).slice(0, 10) : ''}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const updated = { ...ext, date: e.target.value };
                        setWeekData((prev) =>
                          prev
                            ? {
                                ...prev,
                                extraExpenses: prev.extraExpenses.map((row) => (row.id === ext.id ? updated : row)),
                              }
                            : null
                        );
                        queueExtraUpdate(updated);
                      }}
                      className="table-input"
                    />
                  </td>
                  <td>
                    <input
                      type="text"
                      value={ext.concept || ''}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const updated = { ...ext, concept: e.target.value };
                        setWeekData((prev) =>
                          prev
                            ? {
                                ...prev,
                                extraExpenses: prev.extraExpenses.map((row) => (row.id === ext.id ? updated : row)),
                              }
                            : null
                        );
                        queueExtraUpdate(updated);
                      }}
                      className="table-input"
                    />
                  </td>
                  <td>
                    {canEdit ? (
                      <PaymentMethodSelect
                        value={ext.payment_method || ''}
                        methods={paymentMethods}
                        onChange={(pm) => {
                          const updated = { ...ext, payment_method: pm };
                          setWeekData((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  extraExpenses: prev.extraExpenses.map((row) => (row.id === ext.id ? updated : row)),
                                }
                              : null
                          );
                          queueExtraUpdate(updated);
                        }}
                        className="table-input"
                      />
                    ) : (
                      <span>{ext.payment_method || 'Sin especificar'}</span>
                    )}
                  </td>
                  <td>
                    <AmountInputCell
                      value={ext.amount}
                      disabled={!canEdit}
                      onSave={async (val) => {
                        const safeAmount = val ?? 0;
                        const updated = { ...ext, amount: safeAmount };
                        setWeekData((prev) =>
                          prev
                            ? {
                                ...prev,
                                extraExpenses: prev.extraExpenses.map((row) => (row.id === ext.id ? updated : row)),
                              }
                            : null
                        );
                        try {
                          await ApiService.updateExtraExpense(ext.id!, { amount: safeAmount });
                          loadWeekData();
                        } catch (err: any) {
                          error(err.response?.data?.message || 'Error al actualizar gasto extra');
                          loadWeekData();
                        }
                      }}
                      className="table-input input-real-value"
                      placeholder="$ 0"
                    />
                  </td>
                  {canEdit && (
                    <td>
                      <button onClick={() => deleteExtraRow(ext.id!)} className="btn-icon-danger" title="Eliminar">
                        <i className="fa-solid fa-trash"></i>
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {(!weekData.extraExpenses || weekData.extraExpenses.length === 0) && (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="text-center">
                    No se han registrado gastos extra en esta semana.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECCIÓN 3: TOTALES GASTADOS POR CATEGORÍA AL FINAL DE LA SEMANA */}
      <section className="card-pastel section-box">
        <div className="chinese-title-wrapper">
          <h2>Totales Gastados por Categoría (Semana {weekData.week.week_number})</h2>
        </div>

        <div className="category-totals-grid">
          {weekData.categoryTotals?.map((catTotal) => (
            <div
              key={catTotal.categoryId}
              className="category-total-card"
              style={{ backgroundColor: catTotal.categoryColor }}
            >
              <div className="cat-card-header">
                <span className="cat-icon">
                  <CategoryIcon icon={catTotal.categoryIcon} />
                </span>
                <span className="cat-name">{catTotal.categoryName}</span>
              </div>
              <div className="cat-card-body">
                <span>Presupuestado: {formatCurrency(catTotal.totalBudget)}</span>
                <strong>Real Gastado: {formatCurrency(catTotal.totalSpent)}</strong>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECCIÓN 4: TOTALES GASTADOS POR MEDIO DE PAGO AL FINAL DE LA SEMANA */}
      <section className="card-pastel section-box">
        <div className="chinese-title-wrapper">
          <h2>💳 Totales Gastados por Medio de Pago (Semana {weekData.week.week_number})</h2>
        </div>

        <div className="payment-totals-grid">
          {weekData.paymentMethodTotals?.map((pmTotal) => (
            <div
              key={pmTotal.paymentMethod}
              className="payment-total-card"
            >
              <div className="pm-card-header">
                <span className="pm-icon">💳</span>
                <span className="pm-name">{pmTotal.paymentMethod}</span>
              </div>
              <div className="pm-card-body">
                {pmTotal.totalBudget > 0 && (
                  <span>Presupuestado: {formatCurrency(pmTotal.totalBudget)}</span>
                )}
                <strong>Real Gastado: {formatCurrency(pmTotal.totalSpent)}</strong>
                {(pmTotal.totalRealBudget > 0 || pmTotal.totalExtra > 0) && (
                  <span className="pm-breakdown">
                    (Presup. Real: {formatCurrency(pmTotal.totalRealBudget)} | Extra: {formatCurrency(pmTotal.totalExtra)})
                  </span>
                )}
              </div>
            </div>
          ))}
          {(!weekData.paymentMethodTotals || weekData.paymentMethodTotals.length === 0) && (
            <p className="text-center" style={{ color: '#8C7B99', fontStyle: 'italic', gridColumn: '1 / -1' }}>
              No hay consumos registrados por medio de pago en esta semana.
            </p>
          )}
        </div>
      </section>

      {/* MODAL CREAR GASTO EXTRA */}
      {canEdit && showExtraModal && (
        <ModalPortal isOpen={showExtraModal} onClose={() => setShowExtraModal(false)}>
          <div className="modal-overlay" onClick={() => setShowExtraModal(false)}>
            <form
              className="modal-card card-pastel"
              onClick={(e) => e.stopPropagation()}
              onSubmit={saveExtraExpense}
              role="dialog"
              aria-modal="true"
              aria-labelledby="week-extra-modal-title"
            >
              <div className="modal-header">
                <h3 id="week-extra-modal-title">🌸 Agregar Gasto No Presupuestado</h3>
                <button type="button" onClick={() => setShowExtraModal(false)} className="close-btn" aria-label="Cerrar">&times;</button>
              </div>
              <div className="modal-body">
                <div className="form-group">
                  <label htmlFor="weekExtraDate">Fecha:</label>
                  <input
                    id="weekExtraDate"
                    type="date"
                    value={newExtra.date || ''}
                    onChange={(e) => setNewExtra({ ...newExtra, date: e.target.value })}
                    className="form-input"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="weekExtraCat">Categoría:</label>
                  <select
                    id="weekExtraCat"
                    value={newExtra.category_id || categories[0]?.id}
                    onChange={(e) => setNewExtra({ ...newExtra, category_id: parseInt(e.target.value, 10) })}
                    className="form-input"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon?.startsWith('fa-') ? '🏷️' : c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="weekExtraConcept">Concepto / Detalle:</label>
                  <input
                    id="weekExtraConcept"
                    type="text"
                    value={newExtra.concept || ''}
                    onChange={(e) => setNewExtra({ ...newExtra, concept: e.target.value })}
                    placeholder="Ej: Salida espontánea a cenar"
                    className="form-input"
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Medio de Pago:</label>
                  <PaymentMethodSelect
                    value={newExtra.payment_method || ''}
                    methods={paymentMethods}
                    onChange={(pm) => setNewExtra({ ...newExtra, payment_method: pm })}
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="weekExtraAmount">Monto Real Gastado ($):</label>
                  <input
                    id="weekExtraAmount"
                    type="number"
                    min="0"
                    step="any"
                    value={newExtra.amount || ''}
                    onChange={(e) => setNewExtra({ ...newExtra, amount: parseFloat(e.target.value) || 0 })}
                    className="form-input"
                    required
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" onClick={() => setShowExtraModal(false)} className="btn-pastel btn-secondary-pastel" disabled={savingExtra}>
                  Cancelar
                </button>
                <button type="submit" className="btn-pastel btn-primary-pastel" disabled={savingExtra}>
                  {savingExtra ? 'Guardando...' : 'Guardar Gasto Extra'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODAL EDITAR GASTO PRESUPUESTADO */}
      {canEdit && showEditBudgetModal && editingBudgetExpense && (
        <ModalPortal isOpen={showEditBudgetModal} onClose={() => setShowEditBudgetModal(false)}>
          <div className="modal-overlay" onClick={() => setShowEditBudgetModal(false)}>
            <form
              className="modal-card card-pastel"
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveEditedBudget}
              role="dialog"
              aria-modal="true"
              aria-labelledby="week-edit-budget-title"
            >
              <div className="modal-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 id="week-edit-budget-title">✏️ Editar Gasto Presupuestado</h3>
                  {editingBudgetExpense.recurrence_id && (
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#8C7B99' }}>
                      🔁 Este gasto es parte de una serie recurrente
                    </p>
                  )}
                </div>
                <button type="button" onClick={() => setShowEditBudgetModal(false)} className="close-btn" aria-label="Cerrar">&times;</button>
              </div>
              <div className="modal-body">
                <div className="form-group">
                  <label htmlFor="editBudgetDate">Fecha:</label>
                  <input
                    id="editBudgetDate"
                    type="date"
                    value={editingBudgetExpense.date || ''}
                    onChange={(e) => setEditingBudgetExpense({ ...editingBudgetExpense, date: e.target.value })}
                    className="form-input"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="editBudgetCat">Categoría:</label>
                  <select
                    id="editBudgetCat"
                    value={editingBudgetExpense.category_id}
                    onChange={(e) => setEditingBudgetExpense({ ...editingBudgetExpense, category_id: parseInt(e.target.value, 10) })}
                    className="form-input"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon?.startsWith('fa-') ? '🏷️' : c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="editBudgetConcept">Concepto / Detalle:</label>
                  <input
                    id="editBudgetConcept"
                    type="text"
                    value={editingBudgetExpense.concept || ''}
                    onChange={(e) => setEditingBudgetExpense({ ...editingBudgetExpense, concept: e.target.value })}
                    className="form-input"
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Medio de Pago:</label>
                  <PaymentMethodSelect
                    value={editingBudgetExpense.payment_method || ''}
                    methods={paymentMethods}
                    onChange={(pm) => setEditingBudgetExpense({ ...editingBudgetExpense, payment_method: pm })}
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="editBudgetAmount">Monto Presupuestado ($):</label>
                  <input
                    id="editBudgetAmount"
                    type="number"
                    min="0"
                    step="any"
                    value={editingBudgetExpense.budget_amount ?? ''}
                    onChange={(e) => setEditingBudgetExpense({ ...editingBudgetExpense, budget_amount: parseFloat(e.target.value) || 0 })}
                    className="form-input"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="editBudgetReal">Valor Real Gastado ($) (Vacío = Pendiente):</label>
                  <input
                    id="editBudgetReal"
                    type="number"
                    min="0"
                    step="any"
                    value={editingBudgetExpense.real_amount ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setEditingBudgetExpense({
                        ...editingBudgetExpense,
                        real_amount: raw === '' ? null : parseFloat(raw),
                      });
                    }}
                    className="form-input"
                    placeholder="Pendiente"
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" onClick={() => setShowEditBudgetModal(false)} className="btn-pastel btn-secondary-pastel" disabled={savingBudgetModal}>
                  Cancelar
                </button>
                <button type="submit" className="btn-pastel btn-primary-pastel" disabled={savingBudgetModal}>
                  {savingBudgetModal ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* MODAL DE ALCANCE PARA GASTOS RECURRENTES */}
      <RecurrenceScopeModal
        isOpen={recurrenceModal.isOpen}
        action={recurrenceModal.action}
        concept={recurrenceModal.expense?.concept}
        date={recurrenceModal.expense?.date}
        onSelectScope={handleRecurrenceScopeSelect}
        onCancel={() => setRecurrenceModal((prev) => ({ ...prev, isOpen: false }))}
      />

      <style>{`
        .week-container {
          max-width: 1200px;
          margin: 30px auto;
          padding: 0 20px;
          display: flex;
          flex-direction: column;
          gap: 24px;
        }
        .week-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
        }
        .header-nav-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          align-items: center;
        }
        .btn-nav {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .section-box {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .section-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .data-table {
          width: 100%;
          border-collapse: collapse;
        }
        .data-table th, .data-table td {
          padding: 12px;
          border-bottom: 1px solid #FFF0F4;
        }
        .data-table th {
          background: #FFF0F4;
          color: #4A3F55;
          text-align: left;
        }
        .table-input, .table-select {
          width: 100%;
          padding: 8px;
          border-radius: 8px;
          border: 1px solid #F4A6C1;
          font-family: 'Comfortaa', cursive;
          outline: none;
          background: #FFFFFF;
        }
        .input-real-value {
          font-weight: 700;
          color: #D4566A;
        }
        .btn-icon-danger {
          background: #FFE5EC;
          border: 1px solid #F4A6C1;
          color: #D4566A;
          cursor: pointer;
          width: 34px;
          height: 34px;
          border-radius: 8px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 0.95rem;
          transition: background 0.2s ease;
        }
        .btn-icon-danger:hover {
          background: #D4566A;
          color: white;
        }
        .category-totals-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
          gap: 16px;
        }
        .category-total-card {
          padding: 16px;
          border-radius: 16px;
          color: #333;
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.05);
          border: 1.5px solid rgba(0,0,0,0.08);
        }
        .cat-card-header {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          font-size: 1rem;
        }
        .cat-card-body {
          display: flex;
          flex-direction: column;
          font-size: 0.85rem;
        }
        .payment-totals-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
          gap: 16px;
        }
        .payment-total-card {
          padding: 16px;
          border-radius: 16px;
          background: #FFF0F4;
          border: 1.5px solid #F4A6C1;
          color: #4A3F55;
          display: flex;
          flex-direction: column;
          gap: 8px;
          box-shadow: 0 4px 12px rgba(0,0,0,0.04);
        }
        .pm-card-header {
          display: flex;
          align-items: center;
          gap: 8px;
          font-weight: 700;
          font-size: 1.05rem;
          color: #D4566A;
        }
        .pm-card-body {
          display: flex;
          flex-direction: column;
          font-size: 0.88rem;
          gap: 4px;
        }
        .pm-breakdown {
          font-size: 0.78rem;
          color: #8C7B99;
          margin-top: 2px;
        }
        .close-btn { background: none; border: none; font-size: 1.8rem; cursor: pointer; color: #888; }
        .form-group { margin-bottom: 12px; display: flex; flex-direction: column; gap: 4px; }
        .form-input { padding: 8px 12px; border-radius: 10px; border: 1.5px solid #F4A6C1; outline: none; width: 100%; }

        @media (max-width: 768px) {
          .week-container { margin: 14px auto; padding: 0 12px; gap: 16px; }
          .week-header { flex-direction: column; text-align: center; }
          .header-nav-actions { justify-content: center; width: 100%; }
          .section-header { flex-direction: column; text-align: center; gap: 10px; }
          .category-totals-grid, .payment-totals-grid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; }
          .category-total-card, .payment-total-card { padding: 12px; }
        }
      `}</style>
    </div>
  );
};
