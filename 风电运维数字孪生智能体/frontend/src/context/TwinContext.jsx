import { createContext, useCallback, useContext, useMemo, useState } from "react";

// 全局联动状态：当前聚焦的设备（风机或巡检节点）
const TwinContext = createContext(null);

export function TwinProvider({ children }) {
  const [focusedDevice, setFocusedDevice] = useState(null); // { type, id, data }

  const focusDevice = useCallback((device) => {
    setFocusedDevice(device);
    // 交互联动：控制台打印聚焦设备
    if (device?.id) {
      // eslint-disable-next-line no-console
      console.log(`已聚焦设备：${device.id}`);
    }
  }, []);

  const value = useMemo(
    () => ({ focusedDevice, focusDevice }),
    [focusedDevice, focusDevice]
  );

  return <TwinContext.Provider value={value}>{children}</TwinContext.Provider>;
}

export function useTwin() {
  const ctx = useContext(TwinContext);
  if (!ctx) throw new Error("useTwin 必须在 TwinProvider 内使用");
  return ctx;
}
