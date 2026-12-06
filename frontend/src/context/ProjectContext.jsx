import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { projectsApi } from '../api/endpoints';
import { useAuth } from './AuthContext';

const ProjectContext = createContext(null);
const STORAGE_KEY = 'tl-project';

/**
 * Global "which project am I working in" state plus the permissions that
 * depend on it (e.g. a test-lead can only manage projects they belong to).
 */
export function ProjectProvider({ children }) {
  const { user, can } = useAuth();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currentId, setCurrentId] = useState(() => Number(localStorage.getItem(STORAGE_KEY)) || null);

  const refreshProjects = useCallback(async () => {
    if (!user) return [];
    setLoading(true);
    try {
      const { data } = await projectsApi.list();
      setProjects(data);
      return data;
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) refreshProjects().catch(() => {});
    else {
      setProjects([]);
      setLoading(false);
    }
  }, [user, refreshProjects]);

  // keep the selection valid when the list changes (e.g. project deleted)
  useEffect(() => {
    if (loading || !projects.length) return;
    if (!projects.some((p) => p.id === currentId)) {
      const fallback = projects.find((p) => p.status === 'active') ?? projects[0];
      setCurrentId(fallback.id);
    }
  }, [projects, currentId, loading]);

  useEffect(() => {
    if (currentId) localStorage.setItem(STORAGE_KEY, String(currentId));
  }, [currentId]);

  const currentProject = useMemo(() => projects.find((p) => p.id === currentId) ?? null, [projects, currentId]);

  // Admin can manage everything; a test-lead only sees member projects, so if
  // the project is in their list they are a member and may manage it.
  const permissions = useMemo(
    () => ({
      manageProject: Boolean(currentProject) && can('projects:update'),
      writeCases: can('testcases:write'),
      assign: can('testcases:assign'),
      execute: can('executions:run'),
      createDefects: can('defects:create'),
      comment: can('testcases:comment'),
      viewAudit: can('audit:view'),
      readOnly: user?.role === 'read-only',
    }),
    [currentProject, can, user?.role],
  );

  const value = useMemo(
    () => ({ projects, loading, currentProject, projectId: currentProject?.id ?? null, setCurrentProjectId: setCurrentId, refreshProjects, permissions }),
    [projects, loading, currentProject, refreshProjects, permissions],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject() {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used inside <ProjectProvider>');
  return ctx;
}
