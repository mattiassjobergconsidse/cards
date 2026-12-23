/** Penalty points for cards left in hand (RULES_SPEC R-HW-SCORE; spec-synced). */
import { valueTable } from "@cards/cardlib";

export const PENALTIES = valueTable({ 1: 15, "2-9": 5, "10-13": 10 }, { joker: 25 });
