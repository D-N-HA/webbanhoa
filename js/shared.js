/**
 * Tiện ích dùng chung cho trang bán hàng và trang quản trị.
 * Phụ thuộc: @supabase/supabase-js@2, config.js
 */
(function () {
  'use strict';

  const config = window.APP_CONFIG || {};
  const DEFAULT_SHOP = {
    name: 'Mây Hoa',
    tagline: 'Tiệm hoa của những điều dịu dàng',
    phone: '0909 123 456',
    email: 'hello@mayhoa.vn',
    address: 'Số 18 phố Hoa Sữa, Tây Hồ, Hà Nội',
    hours: '08:00 – 21:00 mỗi ngày',
    currency: '₫'
  };
  const SHOP = Object.freeze(Object.assign({}, DEFAULT_SHOP, config.SHOP || {}));

  const ORDER_STATUSES = Object.freeze([
    'Chờ xác nhận',
    'Đang chuẩn bị',
    'Đang giao',
    'Hoàn thành',
    'Đã hủy'
  ]);

  const STATUS_META = Object.freeze({
    'Chờ xác nhận': { tone: 'pending', label: 'Chờ xác nhận' },
    'Đang chuẩn bị': { tone: 'preparing', label: 'Đang chuẩn bị' },
    'Đang giao': { tone: 'shipping', label: 'Đang giao' },
    'Hoàn thành': { tone: 'done', label: 'Hoàn thành' },
    'Đã hủy': { tone: 'cancelled', label: 'Đã hủy' }
  });

  const PLACEHOLDER_IMAGE = 'assets/images/placeholder.svg';

  /* ---------- Kết nối Supabase ---------- */

  function isConfigured() {
    return Boolean(
      config.SUPABASE_URL &&
      config.SUPABASE_ANON_KEY &&
      window.supabase &&
      typeof window.supabase.createClient === 'function'
    );
  }

  let client = null;
  let configError = '';

  if (!window.supabase) {
    configError = 'Không tải được thư viện Supabase. Hãy kiểm tra kết nối mạng rồi tải lại trang.';
  } else if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
    configError = 'Thiếu SUPABASE_URL hoặc SUPABASE_ANON_KEY trong file config.js.';
  } else {
    try {
      client = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
    } catch (error) {
      configError = 'Không thể khởi tạo kết nối Supabase: ' + (error && error.message ? error.message : 'Lỗi không xác định.');
    }
  }

  /* ---------- Chuỗi và định dạng ---------- */

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function toNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : (fallback == null ? 0 : fallback);
  }

  function formatCurrency(value) {
    const amount = Math.round(toNumber(value, 0));
    return new Intl.NumberFormat('vi-VN').format(amount) + SHOP.currency;
  }

  function formatNumber(value) {
    return new Intl.NumberFormat('vi-VN').format(toNumber(value, 0));
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function toLocalISODate(date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function getTodayISO() {
    return toLocalISODate(new Date());
  }

  function addDaysISO(days) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + Number(days || 0));
    return toLocalISODate(d);
  }

  function parseLocalDate(isoDate) {
    if (!isoDate) return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate));
    if (!match) {
      const fallback = new Date(isoDate);
      return Number.isNaN(fallback.getTime()) ? null : fallback;
    }
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  }

  function formatDateVN(isoDate, options) {
    const date = parseLocalDate(isoDate);
    if (!date) return '—';
    try {
      return new Intl.DateTimeFormat('vi-VN', Object.assign(
        { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' },
        options || {}
      )).format(date);
    } catch (error) {
      return toLocalISODate(date);
    }
  }

  function formatShortDateVN(isoDate) {
    return formatDateVN(isoDate, { weekday: undefined });
  }

  function formatDateTimeVN(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', hour12: false
      }).format(date);
    } catch (error) {
      return date.toLocaleString('vi-VN');
    }
  }

  function formatPhoneForDisplay(phone) {
    const raw = String(phone || '').trim();
    const digits = raw.replace(/[^\d+]/g, '');
    if (/^0\d{9}$/.test(digits)) {
      return digits.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');
    }
    return raw || '—';
  }

  function orderCode(id) {
    return '#MH' + String(id == null ? '' : id).padStart(4, '0');
  }

  function safeImageUrl(url) {
    const raw = String(url == null ? '' : url).trim();
    if (!raw) return PLACEHOLDER_IMAGE;
    try {
      const parsed = new URL(raw, window.location.href);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch (error) {
      // URL không hợp lệ: dùng ảnh minh họa.
    }
    return PLACEHOLDER_IMAGE;
  }

  function truncate(value, maxLength) {
    const text = String(value == null ? '' : value).trim();
    if (text.length <= maxLength) return text;
    return text.slice(0, Math.max(0, maxLength - 1)).trimEnd() + '…';
  }

  /* Ảnh lỗi (404, chặn hotlink...) tự chuyển sang ảnh minh họa. */
  document.addEventListener('error', function (event) {
    const target = event.target;
    if (!(target instanceof HTMLImageElement)) return;
    if (target.dataset.fallbackApplied === '1') return;
    target.dataset.fallbackApplied = '1';
    target.src = PLACEHOLDER_IMAGE;
  }, true);

  /* ---------- Thông báo (toast) ---------- */

  function ensureToastRegion() {
    let region = document.getElementById('toastRegion');
    if (!region) {
      region = document.createElement('div');
      region.id = 'toastRegion';
      region.className = 'toast-region';
      region.setAttribute('popover', 'manual');
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-atomic', 'false');
      document.body.appendChild(region);
    }
    return region;
  }

  const TOAST_ICONS = {
    success: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
    error: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5"/><path d="M12 16.5v.1"/><circle cx="12" cy="12" r="9"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v5"/><path d="M12 7.5v.1"/><circle cx="12" cy="12" r="9"/></svg>'
  };

  function showToast(message, type) {
    const region = ensureToastRegion();
    const tone = TOAST_ICONS[type] ? type : 'info';
    const toast = document.createElement('div');
    toast.className = 'toast toast--' + tone;
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    toast.innerHTML = '<span class="toast__icon">' + TOAST_ICONS[tone] + '</span><span class="toast__text"></span>';
    toast.querySelector('.toast__text').textContent = String(message || '');

    region.appendChild(toast);
    while (region.children.length > 3) {
      region.removeChild(region.firstElementChild);
    }
    if (typeof region.showPopover === 'function') {
      try {
        if (!region.matches(':popover-open')) region.showPopover();
      } catch (error) {
        // Trình duyệt cũ không hỗ trợ popover: toast vẫn hiển thị theo lớp z-index.
      }
    }

    const remove = function () {
      if (!toast.isConnected) return;
      toast.classList.add('is-leaving');
      window.setTimeout(function () {
        if (toast.isConnected) toast.remove();
      }, 220);
    };

    const timer = window.setTimeout(remove, tone === 'error' ? 5200 : 3400);
    toast.addEventListener('click', function () {
      window.clearTimeout(timer);
      remove();
    });
  }

  /* ---------- Nút đang xử lý ---------- */

  function setButtonLoading(button, loading, loadingText) {
    if (!button) return;
    if (loading) {
      if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.classList.add('is-loading');
      button.setAttribute('aria-busy', 'true');
      if (loadingText) {
        button.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>' + escapeHtml(loadingText) + '</span>';
      } else if (!button.querySelector('.spinner')) {
        button.insertAdjacentHTML('afterbegin', '<span class="spinner" aria-hidden="true"></span>');
      }
    } else {
      button.disabled = false;
      button.classList.remove('is-loading');
      button.removeAttribute('aria-busy');
      if (button.dataset.originalHtml) {
        button.innerHTML = button.dataset.originalHtml;
        delete button.dataset.originalHtml;
      }
    }
  }

  /* ---------- Dialog tiện ích ---------- */

  function openDialog(dialog) {
    if (!dialog) return;
    document.querySelectorAll('dialog[open]').forEach(function (other) {
      if (other !== dialog) other.close();
    });
    if (!dialog.open) dialog.showModal();
  }

  function bindDialogBasics(dialog) {
    if (!dialog) return;
    const isBusy = function () { return dialog.dataset.busy === 'true'; };
    dialog.addEventListener('cancel', function (event) {
      if (isBusy()) event.preventDefault();
    });
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog && !isBusy()) dialog.close();
    });
    dialog.querySelectorAll('[data-close-dialog]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (!isBusy()) dialog.close();
      });
    });
  }

  /* ---------- Lỗi Supabase ---------- */

  function errorMessage(error, fallback) {
    const base = fallback || 'Đã có lỗi xảy ra. Vui lòng thử lại.';
    if (!error) return base;
    const code = error.code ? String(error.code) : '';
    if (code === '23505') return 'Dữ liệu này đã tồn tại. Vui lòng kiểm tra lại.';
    if (code === '23503') return 'Dữ liệu đang được tham chiếu bởi bảng khác nên không thể thực hiện.';
    if (code === '23502') return 'Thiếu thông tin bắt buộc. Vui lòng kiểm tra lại các trường có dấu *.';
    if (code === '23514') return 'Giá trị nhập vào không nằm trong danh sách cho phép.';
    if (code === '42501' || code === 'PGRST301' || /row-level security|permission denied/i.test(error.message || '')) {
      return 'Supabase đang chặn thao tác này do chính sách bảo mật (RLS). Hãy kiểm tra lại quyền của bảng.';
    }
    if (code === '42P01' || code === 'PGRST205' || /could not find the table|does not exist/i.test(error.message || '')) {
      return 'Không tìm thấy bảng dữ liệu cần thiết trên Supabase.';
    }
    if (/failed to fetch|networkerror|load failed/i.test(error.message || '')) {
      return 'Không kết nối được Supabase. Hãy kiểm tra mạng rồi thử lại.';
    }
    return base;
  }

  /* ---------- Gắn thông tin cửa hàng ---------- */

  function applyShopInfo(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-shop-name]').forEach(function (el) { el.textContent = SHOP.name; });
    scope.querySelectorAll('[data-shop-phone]').forEach(function (el) {
      el.textContent = SHOP.phone;
      if (el.tagName === 'A') el.setAttribute('href', 'tel:' + String(SHOP.phone).replace(/[^\d+]/g, ''));
    });
    scope.querySelectorAll('[data-shop-email]').forEach(function (el) {
      el.textContent = SHOP.email;
      if (el.tagName === 'A') el.setAttribute('href', 'mailto:' + SHOP.email);
    });
    scope.querySelectorAll('[data-shop-address]').forEach(function (el) { el.textContent = SHOP.address; });
    scope.querySelectorAll('[data-shop-hours]').forEach(function (el) { el.textContent = SHOP.hours; });
    scope.querySelectorAll('[data-shop-year]').forEach(function (el) { el.textContent = String(new Date().getFullYear()); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    applyShopInfo(document);
  });

  window.MayHoa = Object.freeze({
    config: config,
    shop: SHOP,
    supabase: client,
    isConfigured: isConfigured(),
    configError: configError,
    ORDER_STATUSES: ORDER_STATUSES,
    STATUS_META: STATUS_META,
    PLACEHOLDER_IMAGE: PLACEHOLDER_IMAGE,
    escapeHtml: escapeHtml,
    normalizeText: normalizeText,
    toNumber: toNumber,
    formatCurrency: formatCurrency,
    formatNumber: formatNumber,
    toLocalISODate: toLocalISODate,
    getTodayISO: getTodayISO,
    addDaysISO: addDaysISO,
    parseLocalDate: parseLocalDate,
    formatDateVN: formatDateVN,
    formatShortDateVN: formatShortDateVN,
    formatDateTimeVN: formatDateTimeVN,
    formatPhoneForDisplay: formatPhoneForDisplay,
    orderCode: orderCode,
    safeImageUrl: safeImageUrl,
    truncate: truncate,
    showToast: showToast,
    setButtonLoading: setButtonLoading,
    openDialog: openDialog,
    bindDialogBasics: bindDialogBasics,
    errorMessage: errorMessage,
    applyShopInfo: applyShopInfo
  });
})();
