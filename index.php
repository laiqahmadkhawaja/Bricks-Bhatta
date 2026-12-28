<!DOCTYPE html>
<html lang="ur" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <meta name="theme-color" content="#B4431E">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <title>بھٹہ منیجر - اینٹوں کے بھٹے کا مکمل حساب</title>
  <link rel="manifest" href="manifest.json">
  <link rel="icon" href="icon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Naskh+Arabic:wght@400;600;700&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="top-loader" id="top-loader"></div>
  <!-- PIN Login Screen -->
  <div class="pin-screen" id="pin-screen" style="display:none">
    <div class="pin-card">
      <div class="pin-logo">🧱</div>
      <div class="pin-title" id="pin-kiln-name">بھٹہ منیجر</div>
      <div class="pin-sub">ایپ کھولنے کے لیے 4 ہندسوں کا پن کوڈ درج کریں</div>
      <div class="pin-dots" id="pin-dots">
        <span></span><span></span><span></span><span></span>
      </div>
      <div class="pin-error" id="pin-error"></div>
      <div class="pin-pad">
        <button type="button" onclick="pinKey('1')">1</button>
        <button type="button" onclick="pinKey('2')">2</button>
        <button type="button" onclick="pinKey('3')">3</button>
        <button type="button" onclick="pinKey('4')">4</button>
        <button type="button" onclick="pinKey('5')">5</button>
        <button type="button" onclick="pinKey('6')">6</button>
        <button type="button" onclick="pinKey('7')">7</button>
        <button type="button" onclick="pinKey('8')">8</button>
        <button type="button" onclick="pinKey('9')">9</button>
        <button type="button" class="pin-fn" onclick="pinClear()">صاف</button>
        <button type="button" onclick="pinKey('0')">0</button>
        <button type="button" class="pin-fn" onclick="pinBack()">⌫</button>
      </div>
      <div class="pin-hint">پہلی بار ڈیفالٹ پن: <span class="num">1234</span> (سیٹنگز سے بدل سکتے ہیں)</div>
    </div>
  </div>

  <div class="app-shell" id="app-shell" style="display:none">
    <header class="top-header">
      <div class="brand">
        <div class="brand-icon">🧱</div>
        <div>
          <div class="brand-title" id="hdr-kiln-name">بھٹہ منیجر</div>
          <div class="brand-sub" id="hdr-owner-name">اینٹوں کے بھٹے کا آسان حساب</div>
        </div>
      </div>
      <div class="header-actions">
        <button class="icon-btn" onclick="openModal('sale')" title="نئی فروخت">➕</button>
        <button class="icon-btn" onclick="openModal('settings')" title="سیٹنگز">⚙️</button>
        <button class="icon-btn" onclick="logoutPin()" title="لاک کریں">🔒</button>
      </div>
    </header>

    <div class="main-wrap">
      <aside class="sidebar-nav" id="sidebar-nav">
        <button class="nav-item active" data-tab="dashboard" onclick="switchTab('dashboard')">
          <span class="nav-ico">🏠</span><span>ڈیش بورڈ</span>
        </button>
        <button class="nav-item" data-tab="sales" onclick="switchTab('sales')">
          <span class="nav-ico">🧱</span><span>فروخت و گاہک</span>
        </button>
        <button class="nav-item" data-tab="production" onclick="switchTab('production')">
          <span class="nav-ico">🔥</span><span>اسٹاک و پیداوار</span>
        </button>
        <button class="nav-item" data-tab="workers" onclick="switchTab('workers')">
          <span class="nav-ico">👷</span><span>مزدور و تنخواہ</span>
        </button>
        <button class="nav-item" data-tab="accounts" onclick="switchTab('accounts')">
          <span class="nav-ico">🏦</span><span>اکاؤنٹس و رپورٹس</span>
        </button>
      </aside>

      <main class="content" id="app-content">
        <div class="empty-state">لوڈ ہو رہا ہے...</div>
      </main>
    </div>

    <nav class="bottom-nav" id="bottom-nav">
      <button class="nav-item active" data-tab="dashboard" onclick="switchTab('dashboard')">
        <span class="nav-ico">🏠</span><span>ہوم</span>
      </button>
      <button class="nav-item" data-tab="sales" onclick="switchTab('sales')">
        <span class="nav-ico">🧱</span><span>فروخت</span>
      </button>
      <button class="nav-item" data-tab="production" onclick="switchTab('production')">
        <span class="nav-ico">🔥</span><span>اسٹاک</span>
      </button>
      <button class="nav-item" data-tab="workers" onclick="switchTab('workers')">
        <span class="nav-ico">👷</span><span>مزدور</span>
      </button>
      <button class="nav-item" data-tab="accounts" onclick="switchTab('accounts')">
        <span class="nav-ico">🏦</span><span>اکاؤنٹس</span>
      </button>
    </nav>
  </div>

  <!-- Modal -->
  <div class="modal-backdrop" id="modal-backdrop" onclick="if(event.target===this) closeModal()">
    <div class="modal-sheet">
      <div class="modal-head">
        <div class="modal-title" id="modal-title">اندراج</div>
        <button class="close-btn" onclick="closeModal()">✕</button>
      </div>
      <div id="modal-body"></div>
    </div>
  </div>

  <!-- Toast -->
  <div class="toast" id="toast"></div>

  <script src="app.js"></script>
  <script>
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  </script>
</body>
</html>
