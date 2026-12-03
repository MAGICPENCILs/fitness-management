// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OccupancyCard } from "./occupancy-card";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("รีเฟรชเฉพาะจำนวนทุก 15 วินาที และแยกโหลดล้มเหลวออกจากศูนย์คน", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ branchId: 17, count: 0 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ branchId: 17, count: 3 }));
  vi.stubGlobal("fetch", fetch);
  await act(async () => { render(<OccupancyCard branchId={17} />); });
  expect(screen.getByText("สมาชิกที่เช็กอินอยู่")).toBeInTheDocument();
  expect(screen.getByText("0 คน")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(15_000));
  expect(screen.queryByText("0 คน")).not.toBeInTheDocument();
  expect(screen.getByText("โหลดจำนวนไม่สำเร็จ")).toBeInTheDocument();
  await act(() => vi.advanceTimersByTimeAsync(15_000));
  expect(screen.getByText("3 คน")).toBeInTheDocument();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(Array(3).fill("/api/access-visits/occupancy"));
});

it("ไม่แสดงจำนวนของอีกสาขาแม้ cookie เปลี่ยนระหว่างเปิดหน้า", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ branchId: 8, count: 57 })));
  await act(async () => { render(<OccupancyCard branchId={17} />); });
  expect(screen.queryByText("57 คน")).not.toBeInTheDocument();
  expect(screen.getByText("โหลดจำนวนไม่สำเร็จ")).toBeInTheDocument();
});
