import { useAuth } from '../context/AuthContext';

/**
 * <Can perform="testcases:write">...</Can>
 * Renders children only when the current role has the permission. Pass
 * `fallback` to show something else (e.g. a disabled button) instead.
 */
export default function Can({ perform, children, fallback = null }) {
  const { can } = useAuth();
  return can(perform) ? children : fallback;
}
