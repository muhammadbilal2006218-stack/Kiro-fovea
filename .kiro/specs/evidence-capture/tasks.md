# Evidence Capture: Tasks

- [x] 1. `types.ts` and `store.ts` with memory + IndexedDB and wipe (req 3, 6-7)
- [x] 2. `annotate.ts` frame annotation and downscale (req 1-2, 4)
- [x] 3. Image cap policy + tests (req 5)
- [x] 4. Timeline sampling (req 8)
- [x] 5. `explain.ts` plain-English reasons + tests
- [x] 6. Wipe button and confirm dialog (req 7)
- [ ] 7. Verify zero network use (req 9). Static guard passes (`npm run check:network`). Still to do: confirm in the browser Network tab.
- [x] 8. `auditLog.ts` and `auditLog.test.ts`: cap, ordering, wipe (req 10-11)
- [x] 9. `integrity.ts` and tests: canonical JSON, chain, record, sidecar, crypto-unavailable fallback (req 12-14)
- [x] 10. `store.ts` version 2 with the `audit` store, logging in `addEvent`, wipe (req 11)
- [x] 11. Audit logging in `App.tsx` and the integrity bundle at End session (req 10, 12)
- [x] 12. Re-check evidence (`verifyRecord`) and its button (req 15)
- [ ] 13. Check in a browser: edit a stored event in DevTools IndexedDB and confirm Re-check flags it; wipe clears the audit store (docs/VERIFICATION.md, section 13).
