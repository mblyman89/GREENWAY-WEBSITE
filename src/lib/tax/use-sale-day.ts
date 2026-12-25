"use client";

import { useEffect, useState } from "react";
import { currentSaleDay } from "@/lib/tax/sales-tax-schedule-core";

/**
 * Today's Pacific day for a live cart or register screen, refreshed while the
 * screen stays open so a tax rate change at midnight shows without a reload.
 * Display only: the moment of payment always reads the day again.
 */
export function useSaleDay(): string {
  const [day, setDay] = useState(currentSaleDay);
  useEffect(() => {
    const id = setInterval(() => setDay(currentSaleDay()), 15_000);
    return () => clearInterval(id);
  }, []);
  return day;
}
