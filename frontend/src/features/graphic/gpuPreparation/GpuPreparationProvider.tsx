import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  GpuPreparationRegisterContext,
  GpuPreparationTasksContext,
  type GpuPreparationTask,
  type RegisterGpuPreparationTask,
} from './GpuPreparationRegistry';

export default function GpuPreparationProvider({ children }: { children: ReactNode }) {
  const nextIdRef = useRef(0);
  const [tasks, setTasks] = useState<GpuPreparationTask[]>([]);
  const register = useCallback<RegisterGpuPreparationTask>((task) => {
    const registered = { ...task, id: nextIdRef.current++ };
    setTasks((current) => [...current, registered]);
    return () => setTasks((current) => current.filter(({ id }) => id !== registered.id));
  }, []);
  const orderedTasks = useMemo(
    () => [...tasks].sort((left, right) => left.id - right.id),
    [tasks],
  );

  return (
    <GpuPreparationRegisterContext.Provider value={register}>
      <GpuPreparationTasksContext.Provider value={orderedTasks}>
        {children}
      </GpuPreparationTasksContext.Provider>
    </GpuPreparationRegisterContext.Provider>
  );
}
