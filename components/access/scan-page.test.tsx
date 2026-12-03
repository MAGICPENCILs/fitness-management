// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ScanPage } from "@/components/access/scan-page";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); refresh.mockClear(); });

it("ไม่ยืนยันเข้าอัตโนมัติ และส่งเฉพาะ scan ID หลังพนักงานยืนยัน", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ result: "APPROVED", scanId: 81 }))
    .mockResolvedValueOnce(Response.json({ visitId: 81 }));
  vi.stubGlobal("fetch", request);
  render(<ScanPage hardwareHealth={{ mode: "disabled", ready: false }} />);
  fireEvent.change(screen.getByLabelText("รหัสบัตรหรือ QR"), { target: { value: "C001" } });
  fireEvent.click(screen.getByRole("button", { name: /^สแกน$/ }));
  const confirm = await screen.findByRole("button", { name: "ยืนยันว่าเข้าพื้นที่แล้ว" });
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(confirm);
  expect(await screen.findByText("บันทึกเข้าแล้ว")).toBeInTheDocument();
  expect(request).toHaveBeenNthCalledWith(2, "/api/access-visits/confirm", expect.objectContaining({ body: '{"scanId":81}' }));
});

it("สแกนออกแค่ค้นหาก่อน แล้วปิดเฉพาะ visit ที่พนักงานยืนยัน", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ visitId: 82, memberCode: "M7", memberName: "Test Member" }))
    .mockResolvedValueOnce(Response.json({ visitId: 82 }));
  vi.stubGlobal("fetch", request);
  render(<ScanPage hardwareHealth={{ mode: "webhook", ready: true }} />);
  fireEvent.click(screen.getByRole("radio", { name: "สแกนออก" }));
  fireEvent.change(screen.getByLabelText("รหัสบัตรหรือ QR"), { target: { value: "C001" } });
  fireEvent.click(screen.getByRole("button", { name: "ค้นหารายการเข้า" }));
  expect(await screen.findByText("Test Member")).toBeInTheDocument();
  expect(request).toHaveBeenCalledExactlyOnceWith("/api/access-visits/checkout", expect.objectContaining({ body: '{"serial":"C001"}' }));
  fireEvent.click(screen.getByRole("button", { name: "ยืนยันบันทึกออก" }));
  expect(await screen.findByText("บันทึกออกแล้ว")).toBeInTheDocument();
  expect(request).toHaveBeenNthCalledWith(2, "/api/access-visits/checkout", expect.objectContaining({ body: '{"serial":"C001","visitId":82}' }));
});

it("ล้าง checkout ที่เลือกทันทีเมื่อเปลี่ยนบัตร", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ visitId: 82, memberCode: "M7", memberName: "Test Member" }));
  vi.stubGlobal("fetch", request);
  render(<ScanPage hardwareHealth={{ mode: "disabled", ready: false }} />);
  fireEvent.click(screen.getByRole("radio", { name: "สแกนออก" }));
  const serial = screen.getByLabelText("รหัสบัตรหรือ QR");
  fireEvent.change(serial, { target: { value: "C001" } });
  fireEvent.click(screen.getByRole("button", { name: "ค้นหารายการเข้า" }));
  expect(await screen.findByRole("button", { name: "ยืนยันบันทึกออก" })).toBeInTheDocument();
  fireEvent.change(serial, { target: { value: "C002" } });
  expect(screen.queryByRole("button", { name: "ยืนยันบันทึกออก" })).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
});

it("เลือกจุดแล้วส่ง ID ของจุด ไม่ใช้เครื่องอ่าน legacy และอัปเดตประวัติ", async () => {
  const request = vi.fn(async () => ({ ok: true, json: async () => ({ result: "APPROVED", door: { opened: false, status: "DISABLED" } }) }));
  vi.stubGlobal("fetch", request);
  render(<ScanPage hardwareHealth={{ mode: "webhook", ready: true }} scanPoints={[{ id: 31, name: "ประตูข้าง" }]} />);
  fireEvent.change(screen.getByRole("combobox", { name: "จุดสแกน" }), { target: { value: "31" } });
  expect(screen.getByRole("button", { name: "อ่านจากเครื่อง" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("รหัสบัตรหรือ QR"), { target: { value: "C001" } });
  fireEvent.click(screen.getByRole("button", { name: /^สแกน$/ }));
  expect(await screen.findByText("จุดนี้ตรวจสิทธิ์เท่านั้น ไม่สั่งเปิดประตู")).toBeInTheDocument();
  expect(request).toHaveBeenCalledExactlyOnceWith("/api/scan", expect.objectContaining({ body: JSON.stringify({ serial: "C001", scanPointId: 31 }) }));
  expect(refresh).toHaveBeenCalled();
});

it("renders scanned member photos directly without an optimizer cache or srcset", async () => {
  const photoUrl = `/member-photos/${"b".repeat(64)}.png`;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({
    result: "APPROVED", member: { id: 7, memberCode: "M7", firstName: "Test", lastName: "Member", photoUrl, expireDate: "2026-12-31", daysLeft: 30 },
  }) })));
  render(<ScanPage hardwareHealth={{ mode: "disabled", ready: false }} />);
  fireEvent.change(screen.getByPlaceholderText("รหัสบัตร เช่น C001"), { target: { value: "C001" } });
  fireEvent.click(screen.getByRole("button", { name: /^สแกน$/ }));
  const photo = await screen.findByRole("img", { name: "รูปสมาชิก Test Member" });
  expect(photo).toHaveAttribute("src", "/member-photos/by-member/7");
  expect(photo).not.toHaveAttribute("srcset");
});

it("remounts the protected image when the same member is scanned with a changed photo reference", async () => {
  const member = { id: 7, memberCode: "M7", firstName: "Test", lastName: "Member", expireDate: "2026-12-31", daysLeft: 30 };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ result: "APPROVED", member: { ...member, photoUrl: `/member-photos/${"a".repeat(64)}.png` } }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ result: "APPROVED", member: { ...member, photoUrl: `/member-photos/${"b".repeat(64)}.png` } }) }));
  render(<ScanPage hardwareHealth={{ mode: "disabled", ready: false }} />);
  fireEvent.change(screen.getByPlaceholderText("รหัสบัตร เช่น C001"), { target: { value: "C001" } });
  const scan = screen.getByRole("button", { name: /^สแกน$/ });
  fireEvent.click(scan);
  const firstPhoto = await screen.findByRole("img", { name: "รูปสมาชิก Test Member" });
  expect(firstPhoto).toHaveAttribute("src", "/member-photos/by-member/7");
  await waitFor(() => expect(scan).toBeEnabled());
  fireEvent.click(scan);
  await waitFor(() => expect(screen.getByRole("img", { name: "รูปสมาชิก Test Member" })).not.toBe(firstPhoto));
  const refreshedPhoto = screen.getByRole("img", { name: "รูปสมาชิก Test Member" });
  expect(firstPhoto).not.toBeInTheDocument();
  expect(refreshedPhoto).toHaveAttribute("src", "/member-photos/by-member/7");
  expect(refreshedPhoto).not.toHaveAttribute("srcset");
});
