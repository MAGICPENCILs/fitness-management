import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { getDashboardData } from "@/lib/dashboard-data";
import { getCurrentBranchId } from "@/lib/branch-service";

export const dynamic = "force-dynamic";

/** เริ่ม dashboard และการติดตามจำนวนใหม่เมื่อสลับสาขา ไม่คงตัวเลขของสาขาเดิมไว้ */
export default async function Home() {
  const branchId = await getCurrentBranchId();
  const data = await getDashboardData(branchId);
  return <DashboardPage key={branchId} branchId={branchId} initialData={data} />;
}
