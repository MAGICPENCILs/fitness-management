// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CheckoutCorrection } from "./checkout-correction";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); refresh.mockClear(); });

it("ค้นหาก่อน แล้วส่งรหัสสมาชิกที่ตรวจแล้วพร้อม visit ID และเหตุผล", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ visitId: 31, memberCode: "M007", memberName: "Test Member" }))
    .mockResolvedValueOnce(Response.json({ visitId: 31 }));
  vi.stubGlobal("fetch", request);
  render(<CheckoutCorrection />);
  fireEvent.click(screen.getByText("แก้ไขรายการเช็กอินค้าง"));
  fireEvent.change(screen.getByLabelText("รหัสสมาชิก"), { target: { value: "m007" } });
  fireEvent.click(screen.getByRole("button", { name: "ค้นหาเช็กอินค้าง" }));
  expect(await screen.findByText("Test Member")).toBeInTheDocument();
  const confirm = screen.getByRole("button", { name: "ยืนยันปิดรายการค้าง" });
  expect(confirm).toBeDisabled();
  fireEvent.change(screen.getByLabelText("เหตุผล"), { target: { value: "MISSED_CHECKOUT" } });
  fireEvent.click(confirm);
  expect(await screen.findByRole("status")).toHaveTextContent("ปิดรายการค้างแล้ว");
  expect(request).toHaveBeenNthCalledWith(1, "/api/access-visits/correct-checkout", expect.objectContaining({ body: '{"memberCode":"m007"}' }));
  expect(request).toHaveBeenNthCalledWith(2, "/api/access-visits/correct-checkout", expect.objectContaining({ body: '{"memberCode":"M007","visitId":31,"reason":"MISSED_CHECKOUT"}' }));
  expect(refresh).toHaveBeenCalledOnce();
});
