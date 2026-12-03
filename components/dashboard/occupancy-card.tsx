"use client";

import { useEffect, useState } from "react";
import { DoorOpen } from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";

/** อัปเดตเฉพาะยอดยืนยันเข้า ไม่ใช้ยอดเดิมหรือศูนย์แทนข้อมูลที่โหลดไม่ได้ */
export function OccupancyCard({ branchId }: { branchId: number }) {
  const [value, setValue] = useState("กำลังโหลด…");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    /** รอคำตอบก่อนเริ่มรอบใหม่ และไม่แสดงผลของสาขาอื่นเมื่อเปลี่ยนสาขาในอีกแท็บ */
    async function poll() {
      try {
        const response = await fetch("/api/access-visits/occupancy", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.branchId !== branchId || !Number.isSafeInteger(data.count) || data.count < 0) throw new Error();
        if (!controller.signal.aborted) setValue(data.count.toLocaleString("th-TH") + " คน");
      } catch {
        if (!controller.signal.aborted) setValue("โหลดจำนวนไม่สำเร็จ");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 15_000);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [branchId]);
  return <StatCard label="สมาชิกที่เช็กอินอยู่" icon={DoorOpen} tone="info" value={<span role="status">{value}</span>} />;
}
