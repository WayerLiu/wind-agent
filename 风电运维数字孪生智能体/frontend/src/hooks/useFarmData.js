import { useEffect, useState } from "react";
import { api } from "../api/client";

// 拉取风场列表 + 当前风场的风机/无人机数据。
// 切换 farmId 时自动重新加载该场站数据。
export function useFarmData(farmId) {
  const [farms, setFarms] = useState([]);
  const [turbines, setTurbines] = useState([]);
  const [drones, setDrones] = useState({ trajectories: [], safe_flight_zones: [] });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  // 风场列表只加载一次
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const f = await api.getFarms();
        if (alive) setFarms(f.farms ?? []);
      } catch (e) {
        if (alive) setError(e.message);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 当前风场的设备数据，随 farmId 变化重新加载
  useEffect(() => {
    if (!farmId) return;
    let alive = true;
    setLoading(true);
    (async () => {
      try {
        const [t, d] = await Promise.all([
          api.getFarmTurbines(farmId),
          api.getDroneTrajectories(farmId),
        ]);
        if (!alive) return;
        setTurbines(t.turbines ?? []);
        setDrones(d ?? { trajectories: [], safe_flight_zones: [] });
        setError(null);
      } catch (e) {
        if (alive) setError(e.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [farmId]);

  return { farms, turbines, drones, error, loading };
}
