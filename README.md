# AutoScan

PWA בעברית (RTL) לזיהוי רכב ישראלי לפי מספר רישוי.

- נתונים אמיתיים ממאגר כלי הרכב של משרד התחבורה (data.gov.il), דרך `autoscan.js`
- גיבוי בצד שרת: `api/vehicle.js` (Vercel Function) אם הדפדפן לא מצליח להתחבר ישירות
- מצלמה אמיתית (getUserMedia), ללא OCR בשלב זה — המספר מאושר ידנית
- Service Worker + manifest, ללא קאש לנתונים חיים
- Deploy: GitHub → Vercel

לא זמין במאגר הפתוח: קילומטראז׳, מספר בעלים, קריאות שירות (Recall), הגבלות משפטיות.
