import { useEffect, useState } from 'react';
import { api } from '../services/pocketbase';
import { useOptionalAuth } from '../contexts/AuthContext';

const NO_GROUPS = [];

export default function useWorkClassGroups(enabled = true) {
  const teacherId = useOptionalAuth()?.teacher?.id;
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    if (!enabled || !teacherId) return;
    let active = true;
    api.getTeachingGroups().then(groups => {
      if (active) setLoaded({ teacherId, groups });
    }).catch(() => {});
    return () => { active = false; };
  }, [enabled, teacherId]);

  return loaded?.teacherId === teacherId ? loaded?.groups || NO_GROUPS : NO_GROUPS;
}
