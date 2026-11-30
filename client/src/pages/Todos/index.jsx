import { useState, useEffect, useMemo } from 'react';
import api from '../../api';
import { PageHeader, Spinner, EmptyState, ModalShell } from '../../components/UI/Primitives';
import { IconTodos, IconPlus, IconSearch, IconEdit, IconTrash } from '../../components/UI/Icons';

export default function TodosPage() {
  const [todos, setTodos] = useState([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, in_progress: 0, completed: 0, high_priority: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    priority: 'medium',
    status: 'pending',
    due_date: '',
  });
  const [saving, setSaving] = useState(false);

  const fetchTodosAndStats = async () => {
    try {
      setLoading(true);
      setError(null);
      const [todosRes, statsRes] = await Promise.all([
        api.get('/todos'),
        api.get('/todos/stats'),
      ]);
      setTodos(todosRes.data);
      setStats(statsRes.data);
    } catch (err) {
      console.error('Failed to fetch todos:', err);
      setError(err.response?.data?.error || 'Failed to load to-do list');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTodosAndStats();
  }, []);

  const filteredTodos = useMemo(() => {
    return todos.filter((todo) => {
      if (statusFilter !== 'all' && todo.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && todo.priority !== priorityFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = todo.title?.toLowerCase().includes(q);
        const matchesDesc = todo.description?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesDesc) return false;
      }
      return true;
    });
  }, [todos, statusFilter, priorityFilter, searchQuery]);

  const openCreateModal = () => {
    setEditingTodo(null);
    setFormData({
      title: '',
      description: '',
      priority: 'medium',
      status: 'pending',
      due_date: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (todo) => {
    setEditingTodo(todo);
    setFormData({
      title: todo.title || '',
      description: todo.description || '',
      priority: todo.priority || 'medium',
      status: todo.status || 'pending',
      due_date: todo.due_date ? todo.due_date.substring(0, 10) : '',
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) return;

    try {
      setSaving(true);
      if (editingTodo) {
        await api.patch(`/todos/${editingTodo.id}`, formData);
      } else {
        await api.post('/todos', formData);
      }
      setIsModalOpen(false);
      await fetchTodosAndStats();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to save task');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (todo) => {
    const newStatus = todo.status === 'completed' ? 'pending' : 'completed';
    try {
      setTodos((prev) =>
        prev.map((t) => (t.id === todo.id ? { ...t, status: newStatus } : t))
      );
      await api.patch(`/todos/${todo.id}`, { status: newStatus });
      const statsRes = await api.get('/todos/stats');
      setStats(statsRes.data);
    } catch (err) {
      console.error('Failed to toggle status:', err);
      fetchTodosAndStats();
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this task?')) return;
    try {
      await api.delete(`/todos/${id}`);
      await fetchTodosAndStats();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to delete task');
    }
  };

  const handleClearCompleted = async () => {
    if (!window.confirm('Are you sure you want to clear all completed tasks?')) return;
    try {
      await api.delete('/todos/completed/clear');
      await fetchTodosAndStats();
    } catch (err) {
      alert(err.response?.data?.error || 'Failed to clear completed tasks');
    }
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'high':
        return (
          <span className="badge bg-[#FDF4F0] text-[#9E4A30] border border-[#D97757]/35">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D97757]" /> High
          </span>
        );
      case 'medium':
        return (
          <span className="badge bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/35">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C99558]" /> Medium
          </span>
        );
      case 'low':
        return (
          <span className="badge bg-[#F7F6F1] text-[#7A827D] border border-[#E9E5DB]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#7A827D]" /> Low
          </span>
        );
      default:
        return null;
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'completed':
        return <span className="badge bg-[#DCE8DC]/70 text-[#193C32] border border-[#78947D]/30">Done</span>;
      case 'in_progress':
        return <span className="badge bg-[#EEF3F0] text-[#26332F] border border-[#78947D]/30">In Progress</span>;
      default:
        return <span className="badge bg-[#FBF6EF] text-[#8F6230] border border-[#C99558]/30">Pending</span>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin To-Do List"
        subtitle="Organize, prioritize, and track administrative tasks for your business."
        actions={
          <>
            {stats.completed > 0 && (
              <button onClick={handleClearCompleted} className="btn-secondary btn-sm">
                Clear Completed ({stats.completed})
              </button>
            )}
            <button onClick={openCreateModal} className="btn-primary">
              <IconPlus className="w-4 h-4" />
              New To-Do
            </button>
          </>
        }
      />

      {/* KPI Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        <div className="stat-card p-4">
          <p className="stat-label">Total Tasks</p>
          <p className="stat-value mt-1">{stats.total}</p>
        </div>
        <div className="stat-card p-4 bg-[#FBF6EF]/50 border-[#C99558]/30">
          <p className="stat-label text-[#8F6230]">Pending</p>
          <p className="stat-value text-[#8F6230] mt-1">{stats.pending}</p>
        </div>
        <div className="stat-card p-4 bg-[#EEF3F0]/60 border-[#78947D]/30">
          <p className="stat-label text-[#475E4B]">In Progress</p>
          <p className="stat-value text-[#193C32] mt-1">{stats.in_progress}</p>
        </div>
        <div className="stat-card p-4 bg-[#F3F7F3] border-[#DCE8DC]">
          <p className="stat-label text-[#475E4B]">Completed</p>
          <p className="stat-value text-[#193C32] mt-1">{stats.completed}</p>
        </div>
        <div className="stat-card p-4 bg-[#FDF4F0]/60 border-[#D97757]/30 col-span-2 md:col-span-1">
          <p className="stat-label text-[#9E4A30]">High Priority</p>
          <p className="stat-value text-[#9E4A30] mt-1">{stats.high_priority}</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="tab-group">
          {[
            { id: 'all', label: 'All Tasks' },
            { id: 'pending', label: 'Pending' },
            { id: 'in_progress', label: 'In Progress' },
            { id: 'completed', label: 'Completed' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`tab-btn text-xs py-1.5 px-3.5 ${statusFilter === tab.id ? 'active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="select-sm w-40"
          >
            <option value="all">All Priorities</option>
            <option value="high">High Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="low">Low Priority</option>
          </select>

          <div className="relative flex-1 md:w-60">
            <IconSearch className="w-4 h-4 text-[#7A827D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input input-sm pl-9"
            />
          </div>
        </div>
      </div>

      {/* Main List */}
      {loading ? (
        <Spinner label="Loading tasks..." />
      ) : error ? (
        <div className="bg-[#FDF4F0] text-[#9E4A30] p-4 rounded-2xl border border-[#F2CFC2] text-sm">
          {error}
        </div>
      ) : filteredTodos.length === 0 ? (
        <EmptyState
          icon={<IconTodos className="w-5 h-5" />}
          title="No tasks found"
          description={
            searchQuery || statusFilter !== 'all' || priorityFilter !== 'all'
              ? 'Try adjusting your filters'
              : 'Add your first task to get started!'
          }
          action={!searchQuery && statusFilter === 'all' && priorityFilter === 'all' && (
            <button onClick={openCreateModal} className="btn-primary btn-sm">
              <IconPlus className="w-4 h-4" /> New To-Do
            </button>
          )}
        />
      ) : (
        <div className="card p-0 divide-y divide-[#F1EFE8] overflow-hidden">
          {filteredTodos.map((todo) => {
            const isDone = todo.status === 'completed';
            const isOverdue =
              todo.due_date &&
              !isDone &&
              new Date(todo.due_date).getTime() < new Date().setHours(0, 0, 0, 0);

            return (
              <div
                key={todo.id}
                className={`p-4 sm:p-5 transition-colors hover:bg-[#FAF9F5] flex items-start gap-4 ${
                  isDone ? 'bg-[#FAF9F5]/60' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() => handleToggleStatus(todo)}
                  className="mt-1 w-4 h-4 rounded border-[#E9E5DB] accent-[#193C32] cursor-pointer shrink-0"
                />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      className={`font-medium text-[#26332F] text-[15px] leading-snug ${
                        isDone ? 'line-through text-[#7A827D]' : ''
                      }`}
                    >
                      {todo.title}
                    </h3>
                    {getPriorityBadge(todo.priority)}
                    {getStatusBadge(todo.status)}
                  </div>

                  {todo.description && (
                    <p className={`text-xs text-[#7A827D] mt-1.5 whitespace-pre-line leading-relaxed ${isDone ? 'opacity-70' : ''}`}>
                      {todo.description}
                    </p>
                  )}

                  <div className="flex items-center gap-4 mt-2.5 text-xs text-[#7A827D] flex-wrap">
                    {todo.due_date && (
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isOverdue ? 'text-[#9E4A30] bg-[#FDF4F0] px-2 py-0.5 rounded-md border border-[#D97757]/30' : 'text-[#7A827D]'
                        }`}
                      >
                        Due: {new Date(todo.due_date).toLocaleDateString()}
                        {isOverdue && ' (Overdue)'}
                      </span>
                    )}
                    {todo.creator_name && (
                      <span>Created by {todo.creator_name}</span>
                    )}
                    <span>
                      {new Date(todo.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => openEditModal(todo)}
                    className="btn-ghost btn-sm p-1.5"
                    title="Edit task"
                  >
                    <IconEdit className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(todo.id)}
                    className="btn-ghost btn-sm p-1.5 text-[#9E4A30] hover:bg-[#FDF4F0]"
                    title="Delete task"
                  >
                    <IconTrash className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Dialog for Add/Edit */}
      {isModalOpen && (
        <ModalShell
          title={editingTodo ? 'Edit Task' : 'Create New Task'}
          onClose={() => setIsModalOpen(false)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="label">Task Title *</label>
              <input
                type="text"
                required
                placeholder="e.g. Audit low stock yarns and trigger reorder"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="input"
              />
            </div>

            <div>
              <label className="label">Description</label>
              <textarea
                rows={3}
                placeholder="Add optional notes or details..."
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="input"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">Priority</label>
                <select
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                  className="select"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <div>
                <label className="label">Status</label>
                <select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                  className="select"
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="label">Due Date</label>
              <input
                type="date"
                value={formData.due_date}
                onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
                className="input"
              />
            </div>

            <div className="pt-3 border-t border-[#E9E5DB] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="btn-secondary flex-1"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-primary flex-1"
              >
                {saving ? 'Saving...' : editingTodo ? 'Update Task' : 'Create Task'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}
