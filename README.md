# 🍜 WuKong POS 2-in-1 (មីហឹរ + Hot Pot)

ប្រព័ន្ធ POS & បំបែកគណនេយ្យ ២ ក្នុង ១ (**មីហឹរ + Hot Pot**) គាំទ្រម៉ាស៊ីនព្រីនផ្ទះបាយ ៥ ស្ថានីយ៍, Cloud Sync (Supabase), Offline Mode, Dynamic Bakong KHQR, និង Telegram Shift Close។

## រចនាសម្ព័ន្ធឯកសារ (Clean Repo — WuKong Only)

- `pos_2in1_wukong.html` — កម្មវិធី POS 2-in-1 ចម្បង
- `index.html` — បញ្ជូនស្វ័យប្រវត្តិទៅ `pos_2in1_wukong.html?branch=WuKong`
- `manifest_2in1.json`, `sw_2in1.js`, `icon-192.png`, `icon-512.png` — PWA & Offline Cache
- `desktop-app/` — Windows Desktop App (`.exe` Setup & Portable) ជាមួយ Silent Print ៥ ម៉ាស៊ីន
- `android-app/` — Android App (`.apk`) ប្រើ Capacitor 6
- `.github/workflows/` — GitHub Actions សម្រាប់ Auto-Build `.exe` និង `.apk`

## របៀប Build App

### ១. តាម GitHub Actions (ណែនាំ — មិនបាច់ដំឡើងកម្មវិធីលើ PC)
1. ចូល Tab **Actions** លើ GitHub
2. រើស **Build WuKong POS 2-in-1 Windows App (.exe)** ឬ **Build WuKong POS 2-in-1 Android App (.apk)**
3. ចុច **Run workflow** រួចទាញយកឯកសារ `.exe` / `.apk` ក្នុង **Artifacts**

### ២. Build Windows `.exe` ផ្ទាល់លើកុំព្យូទ័រ
- ចូលថត `desktop-app/` ហើយ Double-click លើ **`BUILD_WUKONG_EXE.bat`**
