"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Preview = { visitId: number; memberCode: string; memberName: string };

/** เครื่องมือผู้จัดการสำหรับปิด visit ที่ตรวจแล้ว โดยไม่เก็บรหัสบัตรหรือ QR */
export function CheckoutCorrection() {
  const router = useRouter();
  const [memberCode, setMemberCode] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);

  /** หลังค้นหาให้ส่ง ID และรหัสจากรายการที่แสดง ไม่สลับไปหา visit ใหม่ตอนยืนยัน */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !memberCode.trim() || (preview && !reason)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/access-visits/correct-checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preview ? { memberCode: preview.memberCode, visitId: preview.visitId, reason } : { memberCode: memberCode.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "ไม่สามารถแก้รายการค้างได้");
      if (preview) {
        setPreview(null); setReason(""); setMemberCode("");
        setFeedback({ error: false, text: "ปิดรายการค้างแล้ว" });
        router.refresh();
      } else setPreview(data);
    } catch (cause) {
      setFeedback({ error: true, text: cause instanceof Error ? cause.message : "ไม่สามารถแก้รายการค้างได้" });
    } finally { setBusy(false); }
  }

  return (
    <details className="rounded-xl border bg-card p-4 sm:p-6">
      <summary className="cursor-pointer font-semibold">แก้ไขรายการเช็กอินค้าง</summary>
      <p className="mt-2 text-sm text-muted-foreground">ใช้เมื่อยืนยันแล้วว่าสมาชิกออกจากพื้นที่ ระบบจะบันทึกผู้แก้ เหตุผล และเวลาปัจจุบัน ไม่สั่งเปิดประตู</p>
      <form onSubmit={submit} aria-busy={busy} className="mt-4 space-y-3">
        <Label htmlFor="correction-member-code">รหัสสมาชิก</Label>
        <Input id="correction-member-code" value={memberCode} maxLength={20} required readOnly={busy || !!preview}
          onChange={event => { setMemberCode(event.target.value); setFeedback(null); }} />
        {preview ? (
          <div className="space-y-3 rounded-lg border p-3">
            <p className="break-words font-medium">{preview.memberName}</p>
            <p className="text-sm text-muted-foreground">{preview.memberCode} · รายการ #{preview.visitId}</p>
            <Label htmlFor="correction-reason">เหตุผล</Label>
            <select id="correction-reason" value={reason} required disabled={busy} onChange={event => setReason(event.target.value)}
              className="h-11 w-full rounded-lg border border-input bg-background px-3 text-base focus-visible:ring-2 focus-visible:ring-ring">
              <option value="">เลือกเหตุผล</option>
              <option value="MISSED_CHECKOUT">ไม่ได้บันทึกออกตอนออกจากพื้นที่</option>
              <option value="CREDENTIAL_UNAVAILABLE">ไม่มีบัตรหรือ QR ที่ใช้ได้</option>
            </select>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || !reason}>ยืนยันปิดรายการค้าง</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => { setPreview(null); setReason(""); setFeedback(null); }}>ยกเลิก</Button>
            </div>
          </div>
        ) : <Button type="submit" disabled={busy || !memberCode.trim()}>{busy ? "กำลังค้นหา…" : "ค้นหาเช็กอินค้าง"}</Button>}
        {feedback ? <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-destructive" : "text-sm text-success"}>{feedback.text}</p> : null}
      </form>
    </details>
  );
}
