"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScanLine, Loader2, CheckCircle2, DoorOpen, Radio, TriangleAlert, XCircle } from "lucide-react";

type ScanResult = {
  result: "APPROVED" | "REJECTED";
  scanId?: number;
  reason?: string;
  warning?: string | null;
  door?: {
    opened: boolean;
    status: "OPENED" | "DISABLED" | "UNAVAILABLE" | "REJECTED";
  };
  member?: {
    id: number;
    memberCode: string;
    firstName: string;
    lastName: string;
    photoUrl: string | null;
    expireDate: string;
    daysLeft: number;
  };
};
type CheckoutPreview = { visitId: number; memberCode: string; memberName: string };

/** แสดงรูปผ่าน gateway ที่ตรวจสิทธิ์ปัจจุบันโดยไม่ cache และสร้าง image ใหม่เมื่อ reference เปลี่ยนเพื่อไม่แสดงภาพระบุตัวตนเก่า */
export function ScanPage({
  hardwareHealth,
  scanPoints = [],
  children,
}: {
  hardwareHealth: { mode: "disabled" | "simulate" | "webhook"; ready: boolean };
  scanPoints?: { id: number; name: string }[];
  children?: ReactNode;
}) {
  const router = useRouter();
  const [serial, setSerial] = useState("");
  const [pointId, setPointId] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  /** ส่งรหัสบัตรที่ตัดช่องว่างแล้วไปตรวจสิทธิ์ โดยคงผลตอบกลับของเซิร์ฟเวอร์เป็นแหล่งข้อมูลหลัก */
  const handleScan = async () => {
    if (!serial.trim() || loading || reading) return;
    setLoading(true);
    setError("");
    setNotice("");
    setScanResult(null);
    setPreview(null);
    try {
      const res = await fetch(checkout ? "/api/access-visits/checkout" : "/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(checkout ? { serial: serial.trim() } : { serial: serial.trim(), scanPointId: pointId ? Number(pointId) : undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "ไม่สามารถตรวจสิทธิ์ได้");
      if (checkout) setPreview(data);
      else {
        setScanResult(data);
        router.refresh();
      }
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "ไม่สามารถตรวจสิทธิ์ได้");
    } finally {
      setLoading(false);
    }
  };

  /** ยืนยันเฉพาะรายการที่แสดงให้พนักงานตรวจแล้ว ไม่เปลี่ยนเป้าหมายหากส่งคำขอเดิมซ้ำ */
  async function confirmMovement() {
    const body = checkout && preview ? { serial: serial.trim(), visitId: preview.visitId }
      : !checkout && scanResult?.result === "APPROVED" && scanResult.scanId ? { scanId: scanResult.scanId } : null;
    if (!body || loading || reading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(checkout ? "/api/access-visits/checkout" : "/api/access-visits/confirm", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "บันทึกไม่ได้ กรุณาลองอีกครั้ง");
      }
      handleReset();
      setNotice(checkout ? "บันทึกออกแล้ว" : "บันทึกเข้าแล้ว");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "บันทึกไม่ได้ กรุณาลองอีกครั้ง");
    } finally { setLoading(false); }
  }

  /** ขออ่าน credential จาก adapter ฝั่งเซิร์ฟเวอร์ แล้วให้ผู้ใช้กดสแกนเพื่อยืนยันการทำรายการ */
  const handleReadCredential = async () => {
    if (pointId || reading || loading || !hardwareHealth.ready) return;
    setReading(true);
    setError("");
    try {
      const response = await fetch("/api/hardware/credential", { method: "POST" });
      const result = await response.json();
      if (!response.ok || result.status !== "READ")
        throw new Error("เครื่องอ่านไม่พร้อมใช้งาน");
      handleReset();
      setSerial(result.serial);
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "เครื่องอ่านไม่พร้อมใช้งาน");
    } finally {
      setReading(false);
    }
  };

  /** รองรับการกด Enter เพื่อให้เครื่องสแกนและผู้ใช้คีย์บอร์ดส่งรหัสได้ทันที */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleScan();
  };

  /** ล้างผลเดิมก่อนรับสมาชิกคนถัดไป เพื่อลดความเสี่ยงในการอ่านข้อมูลผิดคน */
  const handleReset = () => {
    setScanResult(null);
    setPreview(null);
    setNotice("");
    setSerial("");
    setError("");
  };

  return (
    <div className="mx-auto max-w-lg space-y-6 p-4 sm:p-6 lg:p-8">
      <div>
        <p className="mb-1 text-sm font-medium text-info">Access control</p>
        <h1 className="text-balance text-2xl font-bold sm:text-3xl">สแกนเข้า–ออก</h1>
        <p className="text-muted-foreground text-sm">
          สแกน QR Code หรือพิมพ์รหัสบัตร
        </p>
        <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
          <span className={`size-2 rounded-full ${hardwareHealth.ready ? "bg-success" : "bg-warning"}`} aria-hidden="true" />
          Hardware: {hardwareHealth.mode === "simulate" ? "Simulator" : hardwareHealth.mode === "webhook" ? "Webhook controller" : "ปิดใช้งาน"}
        </div>
      </div>

      <fieldset disabled={loading || reading} className="flex flex-wrap gap-x-5 gap-y-1">
        <legend className="text-sm font-medium">ประเภทการสแกน</legend>
        <label className="inline-flex min-h-11 items-center gap-2"><input type="radio" name="scan-mode" checked={!checkout} className="accent-primary" onChange={() => { setCheckout(false); handleReset(); }} /> สแกนเข้า</label>
        <label className="inline-flex min-h-11 items-center gap-2"><input type="radio" name="scan-mode" checked={checkout} className="accent-primary" onChange={() => { setCheckout(true); setPointId(""); handleReset(); }} /> สแกนออก</label>
      </fieldset>
      {checkout ? <p className="text-sm text-muted-foreground">ค้นหารายการเข้า ก่อนยืนยันบันทึกออก ระบบไม่สั่งเปิดประตู</p> : null}
      {!checkout && scanPoints.length > 0 ? (
        <div className="space-y-2">
          <Label htmlFor="scan-point">จุดสแกน</Label>
          <select id="scan-point" value={pointId} disabled={loading || reading} aria-describedby="scan-point-help"
            className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            onChange={event => { setPointId(event.target.value); handleReset(); }}>
            <option value="">เครื่องเดิม (ไม่ระบุจุด)</option>
            {scanPoints.map(point => <option key={point.id} value={point.id}>{point.name}</option>)}
          </select>
          <p id="scan-point-help" className="text-sm text-muted-foreground">จุดที่ระบุใช้ตรวจสิทธิ์และบันทึกประวัติเท่านั้น ไม่ใช้เครื่องอ่านหรือประตูเดิม</p>
        </div>
      ) : null}
      <div className="space-y-2 rounded-xl border border-info/20 bg-card p-4 shadow-sm">
        <Label htmlFor="scan-serial">รหัสบัตรหรือ QR</Label>
        <div className="flex gap-2">
          <Input id="scan-serial" placeholder="รหัสบัตร เช่น C001" value={serial}
            onChange={e => { handleReset(); setSerial(e.target.value); }} onKeyDown={handleKeyDown} readOnly={loading || reading} autoFocus />
          <Button onClick={handleScan} disabled={loading || reading} className="gap-2 shrink-0">
            {loading ? <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" /> : <ScanLine className="size-4" aria-hidden="true" />}
            {checkout ? "ค้นหารายการเข้า" : "สแกน"}
          </Button>
        </div>
      </div>
      <Button type="button" variant="outline" className="w-full" onClick={handleReadCredential} disabled={reading || loading || !!pointId || !hardwareHealth.ready} aria-describedby={pointId ? "scan-point-help" : undefined}>
        {reading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Radio className="size-4" aria-hidden="true" />}
        อ่านจากเครื่อง
      </Button>
      {error ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p> : null}
      {notice ? <p className="rounded-lg border border-success/30 bg-success-surface p-3 text-sm font-medium text-success" role="status">{notice}</p> : null}
      {preview ? (
        <section aria-label="รายการที่จะบันทึกออก" className="space-y-3 rounded-xl border bg-card p-4">
          <p className="font-semibold">{preview.memberName}</p>
          <p className="text-sm text-muted-foreground">{preview.memberCode} · ตรวจว่าออกจากพื้นที่แล้วก่อนยืนยัน</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={confirmMovement} disabled={loading || reading}>ยืนยันบันทึกออก</Button>
            <Button variant="outline" onClick={handleReset} disabled={loading || reading}>ยกเลิก</Button>
          </div>
        </section>
      ) : null}

      {/* ผลลัพธ์ */}
      {scanResult && (
        <div className={`rounded-2xl border-2 p-6 space-y-4 transition-all ${
          scanResult.result === "APPROVED"
            ? "border-success/40 bg-success-surface"
            : "border-destructive/40 bg-destructive/10"
        }`}>
          {/* Icon + ผล */}
          <div className="flex items-center gap-3">
            {scanResult.result === "APPROVED"
              ? <CheckCircle2 className="w-10 h-10 text-success" />
              : <XCircle className="w-10 h-10 text-destructive" />
            }
            <div>
              <div className={`text-xl font-bold ${
                scanResult.result === "APPROVED" ? "text-success" : "text-destructive"
              }`}>
                {scanResult.result === "APPROVED" ? "อนุญาตเข้าใช้บริการ" : "ไม่อนุญาต"}
              </div>
              {scanResult.reason && (
                <div className="text-sm text-muted-foreground">{scanResult.reason}</div>
              )}
            </div>
          </div>

          {/* ข้อมูลสมาชิก */}
          {scanResult.member && (
            <div className="flex items-center gap-4 border-t border-success/25 pt-2">
              {scanResult.member.photoUrl ? (
                <Image
                  key={scanResult.member.photoUrl}
                  src={`/member-photos/by-member/${scanResult.member.id}`}
                  unoptimized
                  alt={`รูปสมาชิก ${scanResult.member.firstName} ${scanResult.member.lastName}`}
                  width={64}
                  height={64}
                  className="w-16 h-16 rounded-full border-2 border-success/40 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-xl font-bold text-success">
                  {scanResult.member.firstName[0]}
                </div>
              )}
              <div className="space-y-1">
                <div className="font-semibold text-lg">
                  {scanResult.member.firstName} {scanResult.member.lastName}
                </div>
                <div className="text-sm text-muted-foreground">
                  {scanResult.member.memberCode}
                </div>
                <div className="text-sm">
                  หมดอายุ: {new Date(scanResult.member.expireDate).toLocaleDateString("th-TH", {
                    year: "numeric", month: "long", day: "numeric"
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Warning */}
          {scanResult.warning && (
            <div className="flex items-center gap-2 rounded-lg border border-warning/30 bg-warning-surface px-4 py-2 text-sm font-medium text-warning-foreground" role="status">
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              <span>{scanResult.warning} — กรุณาต่ออายุ</span>
            </div>
          )}

          {scanResult.result === "APPROVED" && scanResult.door ? (
            <div className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium ${scanResult.door.opened ? "border-success/30 bg-success-surface text-success" : "border-warning/30 bg-warning-surface text-warning-foreground"}`} role="status">
              {scanResult.door.opened ? <DoorOpen className="size-4" aria-hidden="true" /> : <TriangleAlert className="size-4" aria-hidden="true" />}
              <span>{scanResult.door.opened ? "ประตูเปิดแล้ว" : pointId ? "จุดนี้ตรวจสิทธิ์เท่านั้น ไม่สั่งเปิดประตู" : "ผ่านสิทธิ์แล้ว แต่ประตูยังไม่เปิด กรุณาตรวจ controller"}</span>
            </div>
          ) : null}

          {/* ปุ่มสแกนต่อ */}
          {scanResult.result === "APPROVED" && scanResult.scanId ? (
            <div className="space-y-2 border-t pt-3">
              <p id="confirm-entry-help" className="text-sm text-muted-foreground">ยืนยันเมื่อเห็นสมาชิกผ่านทางเข้าสาขาแล้วเท่านั้น ไม่ใช้กับการสแกนภายในพื้นที่</p>
              <Button className="w-full" onClick={confirmMovement} disabled={loading || reading} aria-describedby="confirm-entry-help">ยืนยันว่าเข้าพื้นที่แล้ว</Button>
            </div>
          ) : null}
          <Button variant="outline" className="w-full" onClick={handleReset} disabled={loading || reading}>
            สแกนต่อ
          </Button>
        </div>
      )}
      {children}
    </div>
  );
}
