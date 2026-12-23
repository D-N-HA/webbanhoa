/**
 * Mây Hoa – Trang quản trị
 * Đơn hàng: xem, tìm/lọc, cập nhật trạng thái.
 * Sản phẩm: xem, tìm, thêm mới, xóa.
 */
(function () {
  'use strict';

  const M = window.MayHoa;
  if (!M) return;

  const els = {};
  const state = {
    categories: [],
    products: [],
    orders: [],
    itemsByOrder: new Map(),
    loading: false,
    loadedOnce: false,
    lastUpdated: null,
    ordersQuery: '',
    ordersStatus: 'all',
    productsQuery: '',
    activeTab: 'orders',
    savingProduct: false,
    updatingOrderId: null,
    pendingDeleteId: null,
    deleting: false
  };

  const ICONS = {
    bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 8.5h13l1 11.5h-15l1-11.5Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/></svg>',
    flower: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V10"/><path d="M12 15c-3.8-.5-6.2-2.8-7-7 3.8.5 6.2 2.8 7 7Z"/><path d="M12 11c3.8-.5 6.2-2.8 7-7-3.8.5-6.2 2.8-7 7Z"/><circle cx="12" cy="6" r="2.5"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 10.5 3.75 3.75 0 0 1 17.5 18H7Z"/><path d="M12 13v5M9.5 15.5 12 13l2.5 2.5"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M10 11v5M14 11v5"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };

  /* ====================== Chuẩn hóa dữ liệu ====================== */

  function normalizeProduct(row) {
    return {
      id: row.id,
      category_id: row.category_id,
      name: String(row.name == null ? '' : row.name),
      price: Math.max(0, Math.round(M.toNumber(row.price, 0))),
      description: String(row.description == null ? '' : row.description),
      image_url: String(row.image_url == null ? '' : row.image_url),
      stock: Math.max(0, Math.floor(M.toNumber(row.stock, 0))),
      is_featured: Boolean(row.is_featured),
      created_at: row.created_at || ''
    };
  }

  function normalizeOrder(row) {
    return {
      id: row.id,
      customer_name: String(row.customer_name == null ? '' : row.customer_name),
      phone: String(row.phone == null ? '' : row.phone),
      address: String(row.address == null ? '' : row.address),
      delivery_date: String(row.delivery_date == null ? '' : row.delivery_date),
      card_message: String(row.card_message == null ? '' : row.card_message),
      total_amount: Math.max(0, Math.round(M.toNumber(row.total_amount, 0))),
      status: String(row.status == null ? M.ORDER_STATUSES[0] : row.status),
      created_at: row.created_at || ''
    };
  }

  function getCategoryName(categoryId) {
    const category = state.categories.find(function (item) { return String(item.id) === String(categoryId); });
    return category ? category.name : 'Chưa phân loại';
  }

  function statusTone(status) {
    const meta = M.STATUS_META[status];
    return meta ? meta.tone : 'pending';
  }

  function timeLabel(date) {
    try {
      return new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
    } catch (error) {
      return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }
  }

  /* ====================== Trạng thái giao diện ====================== */

  function emptyStateHtml(options) {
    return '<div class="empty-state">' +
      '<span class="empty-state__icon">' + (options.icon || ICONS.flower) + '</span>' +
      '<h3>' + M.escapeHtml(options.title) + '</h3>' +
      '<p>' + M.escapeHtml(options.text) + '</p>' +
      (options.action ? '<button class="btn btn--primary" type="button" ' + options.action.attrs + '>' + M.escapeHtml(options.action.label) + ICONS.arrow + '</button>' : '') +
      '</div>';
  }

  function renderAdminLoading(container, text) {
    container.innerHTML = '<div class="admin-loading"><span class="spinner" aria-hidden="true"></span><p>' + M.escapeHtml(text) + '</p></div>';
  }

  function renderAdminError(container, message) {
    container.innerHTML = emptyStateHtml({
      icon: ICONS.cloud,
      title: 'Chưa tải được dữ liệu',
      text: message,
      action: { label: 'Thử tải lại', attrs: 'data-admin-retry' }
    });
  }

  function showGlobalAlert(message) {
    els.globalAlertText.textContent = message;
    els.globalAlert.hidden = false;
  }

  function hideGlobalAlert() {
    els.globalAlert.hidden = true;
    els.globalAlertText.textContent = '';
  }

  function setStatsLoading() {
    [['statOrders', 'statOrdersNote'], ['statPending', 'statPendingNote'], ['statShipping', 'statShippingNote'], ['statRevenue', 'statRevenueNote']].forEach(function (ids) {
      document.getElementById(ids[0]).textContent = '—';
      document.getElementById(ids[1]).textContent = 'Đang tải dữ liệu…';
    });
  }

  function setStatsError() {
    [['statOrders', 'statOrdersNote'], ['statPending', 'statPendingNote'], ['statShipping', 'statShippingNote'], ['statRevenue', 'statRevenueNote']].forEach(function (ids) {
      document.getElementById(ids[0]).textContent = '—';
      document.getElementById(ids[1]).textContent = 'Chưa tải được dữ liệu';
    });
  }

  function handleInitialLoadError(message) {
    state.loadError = message;
    els.addProductBtn.disabled = true;
    els.lastUpdated.textContent = 'Chưa thể kết nối Supabase';
    setStatsError();
    els.tabOrdersCount.textContent = '—';
    els.tabProductsCount.textContent = '—';
    els.productListCount.textContent = 'Chưa tải được danh sách sản phẩm';
    renderAdminError(els.ordersContent, message);
    renderAdminError(els.productsContent, message);
    showGlobalAlert(message);
  }

  function setLastUpdated() {
    state.lastUpdated = new Date();
    els.lastUpdated.textContent = 'Cập nhật lúc ' + timeLabel(state.lastUpdated);
  }

  function updateStats() {
    const total = state.orders.length;
    const pending = state.orders.filter(function (order) { return order.status === 'Chờ xác nhận'; }).length;
    const preparing = state.orders.filter(function (order) { return order.status === 'Đang chuẩn bị'; }).length;
    const shipping = state.orders.filter(function (order) { return order.status === 'Đang giao'; }).length;
    const done = state.orders.filter(function (order) { return order.status === 'Hoàn thành'; }).length;
    const revenue = state.orders.reduce(function (sum, order) {
      return order.status === 'Đã hủy' ? sum : sum + order.total_amount;
    }, 0);

    document.getElementById('statOrders').textContent = M.formatNumber(total);
    document.getElementById('statOrdersNote').textContent = total > 0 ? 'Tất cả đơn trong hệ thống' : 'Chưa có đơn hoa nào';
    document.getElementById('statPending').textContent = M.formatNumber(pending);
    document.getElementById('statPendingNote').textContent = preparing + ' đơn đang chuẩn bị';
    document.getElementById('statShipping').textContent = M.formatNumber(shipping);
    document.getElementById('statShippingNote').textContent = done + ' đơn đã hoàn thành';
    document.getElementById('statRevenue').textContent = M.formatCurrency(revenue);
    document.getElementById('statRevenueNote').textContent = 'Không gồm đơn đã hủy';
  }

  function updateTabCounts() {
    els.tabOrdersCount.textContent = state.orders.length + ' đơn';
    els.tabProductsCount.textContent = state.products.length + ' sản phẩm';
    els.productListCount.textContent = state.products.length > 0
      ? 'Có ' + state.products.length + ' sản phẩm trong cửa hàng. Sản phẩm mới thêm sẽ ở đầu danh sách.'
      : 'Cửa hàng chưa có sản phẩm nào.';
  }

  /* ====================== Tải toàn bộ dữ liệu ====================== */

  async function loadAll() {
    if (state.loading) return;
    state.loading = true;
    const initial = !state.loadedOnce;

    els.refreshAllBtn.disabled = true;
    els.reloadOrdersBtn.disabled = true;
    els.reloadOrdersBtn.classList.add('is-spinning');

    if (initial) {
      hideGlobalAlert();
      setStatsLoading();
      els.lastUpdated.textContent = 'Đang kết nối Supabase…';
      els.tabOrdersCount.textContent = '—';
      els.tabProductsCount.textContent = '—';
      els.productListCount.textContent = 'Đang tải danh sách sản phẩm…';
      els.addProductBtn.disabled = true;
      renderAdminLoading(els.ordersContent, 'Đang tải danh sách đơn hoa…');
      renderAdminLoading(els.productsContent, 'Đang tải danh sách sản phẩm…');
    } else {
      els.refreshAllBtn.classList.add('is-loading');
      els.refreshAllBtn.setAttribute('aria-busy', 'true');
      els.lastUpdated.textContent = 'Đang làm mới dữ liệu…';
    }

    let succeeded = false;
    try {
      if (!M.isConfigured) {
        const configError = new Error(M.configError || 'Chưa cấu hình kết nối Supabase trong file config.js.');
        configError.isConfigError = true;
        throw configError;
      }

      const responses = await Promise.all([
        M.supabase.from('categories').select('id, name, description').order('id', { ascending: true }),
        M.supabase.from('products')
          .select('id, category_id, name, price, description, image_url, stock, is_featured, created_at')
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false }),
        M.supabase.from('orders')
          .select('id, customer_name, phone, address, delivery_date, card_message, total_amount, status, created_at')
          .order('created_at', { ascending: false }),
        M.supabase.from('order_items')
          .select('id, order_id, product_id, product_name, quantity, unit_price')
          .order('id', { ascending: true })
      ]);

      const labels = ['categories', 'products', 'orders', 'order_items'];
      for (let i = 0; i < responses.length; i += 1) {
        if (responses[i].error) {
          const error = responses[i].error;
          console.error('Lỗi khi tải bảng ' + labels[i] + ':', error);
          throw error;
        }
      }

      state.categories = (responses[0].data || []).map(function (row) {
        return { id: row.id, name: String(row.name == null ? '' : row.name), description: String(row.description == null ? '' : row.description) };
      }).filter(function (row) { return row.name; });

      state.products = (responses[1].data || []).map(normalizeProduct);
      state.orders = (responses[2].data || []).map(normalizeOrder);

      const itemsByOrder = new Map();
      (responses[3].data || []).forEach(function (row) {
        const key = String(row.order_id);
        if (!itemsByOrder.has(key)) itemsByOrder.set(key, []);
        itemsByOrder.get(key).push({
          id: row.id,
          order_id: row.order_id,
          product_id: row.product_id,
          product_name: String(row.product_name == null ? '' : row.product_name),
          quantity: Math.max(0, Math.floor(M.toNumber(row.quantity, 0))),
          unit_price: Math.max(0, Math.round(M.toNumber(row.unit_price, 0)))
        });
      });
      state.itemsByOrder = itemsByOrder;

      state.loadedOnce = true;
      state.loadError = '';
      succeeded = true;

      els.addProductBtn.disabled = false;
      hideGlobalAlert();
      renderCategoryOptions();
      updateStats();
      updateTabCounts();
      renderOrders();
      renderProducts();
    } catch (error) {
      console.error('Không tải được dữ liệu quản trị:', error);
      const message = error && error.isConfigError
        ? error.message
        : M.errorMessage(error, 'Không thể kết nối Supabase để tải dữ liệu quản trị. Vui lòng thử lại.');

      if (!state.loadedOnce) {
        handleInitialLoadError(message);
      } else {
        els.lastUpdated.textContent = 'Làm mới thất bại lúc ' + timeLabel(new Date());
        M.showToast('Không thể làm mới dữ liệu: ' + message, 'error');
      }
    } finally {
      state.loading = false;
      els.refreshAllBtn.disabled = false;
      els.refreshAllBtn.classList.remove('is-loading');
      els.refreshAllBtn.removeAttribute('aria-busy');
      els.reloadOrdersBtn.disabled = false;
      els.reloadOrdersBtn.classList.remove('is-spinning');
      if (succeeded) setLastUpdated();
    }
  }

  function renderCategoryOptions() {
    const current = els.productCategory.value;
    if (state.categories.length === 0) {
      els.productCategory.innerHTML = '<option value="">Chưa có danh mục trong Supabase</option>';
      return;
    }
    let html = '<option value="">Chọn danh mục</option>';
    state.categories.forEach(function (category) {
      html += '<option value="' + M.escapeHtml(String(category.id)) + '">' + M.escapeHtml(category.name) + '</option>';
    });
    els.productCategory.innerHTML = html;
    if (current && state.categories.some(function (category) { return String(category.id) === current; })) {
      els.productCategory.value = current;
    }
  }

  /* ====================== Đơn hàng ====================== */

  function statusOptionsHtml(selectedStatus) {
    const statuses = M.ORDER_STATUSES.slice();
    if (selectedStatus && statuses.indexOf(selectedStatus) === -1) statuses.unshift(selectedStatus);
    return statuses.map(function (status) {
      return '<option value="' + M.escapeHtml(status) + '"' + (status === selectedStatus ? ' selected' : '') + '>' + M.escapeHtml(status) + '</option>';
    }).join('');
  }

  function orderMatches(order) {
    if (state.ordersStatus !== 'all' && order.status !== state.ordersStatus) return false;
    const query = M.normalizeText(state.ordersQuery);
    if (!query) return true;
    const haystack = M.normalizeText([
      M.orderCode(order.id),
      'mh' + order.id,
      order.customer_name,
      order.phone,
      order.phone.replace(/\s/g, ''),
      order.address
    ].join(' '));
    return haystack.indexOf(query) !== -1;
  }

  function orderRowHtml(order) {
    const idAttr = M.escapeHtml(String(order.id));
    const code = M.escapeHtml(M.orderCode(order.id));
    const items = state.itemsByOrder.get(String(order.id)) || [];
    const tone = statusTone(order.status);
    const phoneDigits = order.phone.replace(/[^\d+]/g, '');
    const telHref = 'tel:' + M.escapeHtml(phoneDigits);

    const itemsHtml = items.length > 0
      ? '<ul class="order-items">' + items.map(function (item) {
          return '<li><span>' + M.formatNumber(item.quantity) + ' × ' + M.escapeHtml(item.product_name) + '</span><small>' + M.formatCurrency(item.unit_price * item.quantity) + '</small></li>';
        }).join('') + '</ul>'
      : '<span class="cell-muted">Chưa có sản phẩm</span>';

    return '<tr data-order-row="' + idAttr + '">' +
      '<td>' +
        '<span class="order-code">' + code + '</span>' +
        '<span class="cell-muted">' + M.escapeHtml(M.formatDateTimeVN(order.created_at)) + '</span>' +
      '</td>' +
      '<td>' +
        '<strong class="cell-strong">' + M.escapeHtml(order.customer_name) + '</strong>' +
        '<a class="cell-link" href="' + telHref + '">' + M.escapeHtml(M.formatPhoneForDisplay(order.phone)) + '</a>' +
        '<span class="cell-muted cell-address">' + M.escapeHtml(order.address) + '</span>' +
      '</td>' +
      '<td>' +
        '<span class="delivery-date">' + M.escapeHtml(M.formatDateVN(order.delivery_date)) + '</span>' +
        (order.card_message ? '<span class="card-message">“' + M.escapeHtml(order.card_message) + '”</span>' : '') +
      '</td>' +
      '<td>' + itemsHtml + '</td>' +
      '<td><strong class="order-total">' + M.formatCurrency(order.total_amount) + '</strong></td>' +
      '<td>' +
        '<label class="sr-only" for="status-' + idAttr + '">Trạng thái đơn ' + code + '</label>' +
        '<select class="status-select status-select--' + tone + '" id="status-' + idAttr + '" data-order-status data-order-id="' + idAttr + '">' +
          statusOptionsHtml(order.status) +
        '</select>' +
      '</td>' +
    '</tr>';
  }

  function renderOrders() {
    if (!state.loadedOnce) return;

    if (state.orders.length === 0) {
      els.ordersContent.innerHTML = emptyStateHtml({
        icon: ICONS.bag,
        title: 'Chưa có đơn hoa nào',
        text: 'Khi khách hàng đặt hoa trên trang bán hàng, đơn mới sẽ xuất hiện tại đây để bạn xác nhận và giao hoa.',
        action: { label: 'Mở trang bán hàng', attrs: 'data-admin-open-shop' }
      });
      return;
    }

    const filtered = state.orders.filter(orderMatches);
    if (filtered.length === 0) {
      els.ordersContent.innerHTML = emptyStateHtml({
        icon: ICONS.search,
        title: 'Không tìm thấy đơn phù hợp',
        text: 'Thử từ khóa khác hoặc bỏ bộ lọc trạng thái để xem tất cả đơn hoa.',
        action: { label: 'Xóa bộ lọc đơn', attrs: 'data-admin-clear-orders' }
      });
      return;
    }

    els.ordersContent.innerHTML = '<div class="table-wrap">' +
      '<table class="data-table orders-table">' +
        '<thead><tr>' +
          '<th scope="col">Đơn hoa</th>' +
          '<th scope="col">Khách hàng</th>' +
          '<th scope="col">Giao hoa &amp; lời chúc</th>' +
          '<th scope="col">Sản phẩm</th>' +
          '<th scope="col">Tổng tiền</th>' +
          '<th scope="col">Trạng thái</th>' +
        '</tr></thead>' +
        '<tbody>' + filtered.map(orderRowHtml).join('') + '</tbody>' +
      '</table>' +
    '</div>';
  }

  async function updateOrderStatus(orderId, newStatus, select) {
    const order = state.orders.find(function (item) { return String(item.id) === String(orderId); });
    if (!order) return;
    const previousStatus = order.status;
    if (newStatus === previousStatus) return;
    if (state.updatingOrderId !== null) {
      select.value = previousStatus;
      M.showToast('Vui lòng chờ cập nhật trước hoàn tất.', 'info');
      return;
    }
    if (M.ORDER_STATUSES.indexOf(newStatus) === -1) {
      select.value = previousStatus;
      return;
    }

    state.updatingOrderId = String(order.id);
    select.disabled = true;
    select.classList.add('is-saving');

    let succeeded = false;
    try {
      const res = await M.supabase
        .from('orders')
        .update({ status: newStatus })
        .eq('id', order.id)
        .select('id, status')
        .single();
      if (res.error) throw res.error;
      if (!res.data) throw new Error('Supabase không trả về đơn hàng đã cập nhật.');
      order.status = res.data.status || newStatus;
      succeeded = true;
    } catch (error) {
      console.error('Không cập nhật được trạng thái đơn:', error);
      select.value = previousStatus;
      M.showToast('Không thể cập nhật trạng thái đơn: ' + M.errorMessage(error, 'Vui lòng thử lại.'), 'error');
    } finally {
      state.updatingOrderId = null;
      if (select.isConnected) {
        select.disabled = false;
        select.classList.remove('is-saving');
      }
    }

    if (!succeeded) return;

    updateStats();
    updateTabCounts();

    if (state.ordersStatus !== 'all' && order.status !== state.ordersStatus) {
      renderOrders();
    } else if (select.isConnected) {
      select.className = 'status-select status-select--' + statusTone(order.status);
    }
    M.showToast('Đơn ' + M.orderCode(order.id) + ' đã chuyển sang “' + order.status + '”.', 'success');
  }

  /* ====================== Sản phẩm ====================== */

  function productMatches(product) {
    const query = M.normalizeText(state.productsQuery);
    if (!query) return true;
    return M.normalizeText(product.name + ' ' + getCategoryName(product.category_id)).indexOf(query) !== -1;
  }

  function productRowHtml(product) {
    const idAttr = M.escapeHtml(String(product.id));
    const name = M.escapeHtml(product.name);
    const category = M.escapeHtml(getCategoryName(product.category_id));
    const description = product.description.trim();
    const stockLabel = product.stock > 0 ? 'Kho: ' + product.stock : 'Hết hàng';

    return '<article class="admin-product-row" data-product-row="' + idAttr + '">' +
      '<img src="' + M.escapeHtml(M.safeImageUrl(product.image_url)) + '" alt="' + name + '" width="68" height="82" loading="lazy" decoding="async">' +
      '<div class="admin-product-row__main">' +
        '<div class="admin-product-row__tags">' +
          '<span class="tag">' + category + '</span>' +
          (product.is_featured ? '<span class="tag tag--featured">Nổi bật</span>' : '') +
        '</div>' +
        '<h3>' + name + '</h3>' +
        '<p>' + M.escapeHtml(description || 'Chưa có mô tả cho sản phẩm này.') + '</p>' +
      '</div>' +
      '<div class="admin-product-row__side">' +
        '<strong>' + M.formatCurrency(product.price) + '</strong>' +
        '<span class="stock-badge stock-badge--' + (product.stock > 0 ? 'ok' : 'out') + '">' + stockLabel + '</span>' +
      '</div>' +
      '<button class="delete-btn" type="button" data-delete-product="' + idAttr + '" aria-label="Xóa ' + name + ' khỏi cửa hàng" title="Xóa sản phẩm">' + ICONS.trash + '</button>' +
    '</article>';
  }

  function renderProducts() {
    if (!state.loadedOnce) return;

    if (state.products.length === 0) {
      els.productsContent.innerHTML = emptyStateHtml({
        icon: ICONS.flower,
        title: 'Cửa hàng chưa có sản phẩm nào',
        text: 'Hãy thêm bó hoa đầu tiên bằng biểu mẫu bên cạnh. Sản phẩm sẽ xuất hiện ngay trên trang bán hàng.',
        action: { label: 'Thêm sản phẩm đầu tiên', attrs: 'data-admin-focus-form' }
      });
      return;
    }

    const filtered = state.products.filter(productMatches);
    if (filtered.length === 0) {
      els.productsContent.innerHTML = emptyStateHtml({
        icon: ICONS.search,
        title: 'Không tìm thấy sản phẩm phù hợp',
        text: 'Không có sản phẩm nào khớp với từ khóa “' + state.productsQuery.trim() + '”. Hãy thử tên hoa hoặc danh mục khác.',
        action: { label: 'Xóa tìm kiếm', attrs: 'data-admin-clear-products' }
      });
      return;
    }

    els.productsContent.innerHTML = '<div class="admin-product-list">' + filtered.map(productRowHtml).join('') + '</div>';
  }

  /* ---------- Form thêm sản phẩm ---------- */

  const productFields = [
    {
      name: 'name', inputId: 'productName', errorId: 'productNameError',
      validate: function (value) {
        const text = value.trim();
        if (!text) return 'Vui lòng nhập tên sản phẩm.';
        if (text.length < 2) return 'Tên sản phẩm cần có ít nhất 2 ký tự.';
        if (text.length > 120) return 'Tên sản phẩm không được vượt quá 120 ký tự.';
        return '';
      }
    },
    {
      name: 'category_id', inputId: 'productCategory', errorId: 'productCategoryError',
      validate: function (value) {
        if (state.categories.length === 0) return 'Chưa có danh mục trong Supabase. Hãy tạo danh mục trước khi thêm sản phẩm.';
        if (!value) return 'Vui lòng chọn danh mục cho sản phẩm.';
        if (!state.categories.some(function (category) { return String(category.id) === String(value); })) return 'Danh mục đã chọn không còn tồn tại.';
        return '';
      }
    },
    {
      name: 'price', inputId: 'productPrice', errorId: 'productPriceError',
      validate: function (value) {
        const text = value.trim();
        if (!text) return 'Vui lòng nhập giá bán.';
        const price = Number(text);
        if (!Number.isFinite(price)) return 'Giá bán không hợp lệ.';
        if (price < 1000) return 'Giá bán tối thiểu là 1.000₫.';
        if (price > 100000000) return 'Giá bán tối đa là 100.000.000₫.';
        return '';
      }
    },
    {
      name: 'stock', inputId: 'productStock', errorId: 'productStockError',
      validate: function (value) {
        const text = value.trim();
        if (!text) return 'Vui lòng nhập số lượng trong kho.';
        const stock = Number(text);
        if (!Number.isFinite(stock) || !Number.isInteger(stock)) return 'Số lượng trong kho phải là số nguyên.';
        if (stock < 0) return 'Số lượng trong kho không được âm.';
        if (stock > 99999) return 'Số lượng trong kho tối đa là 99.999.';
        return '';
      }
    },
    {
      name: 'image_url', inputId: 'productImageUrl', errorId: 'productImageUrlError',
      validate: function (value) {
        const text = value.trim();
        if (!text) return '';
        try {
          const url = new URL(text);
          if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'Liên kết ảnh phải bắt đầu bằng http:// hoặc https://.';
          return '';
        } catch (error) {
          return 'Liên kết ảnh chưa đúng định dạng. Ví dụ: https://images.unsplash.com/...';
        }
      }
    },
    {
      name: 'description', inputId: 'productDescription', errorId: 'productDescriptionError',
      validate: function (value) {
        if (value.trim().length > 500) return 'Mô tả không được vượt quá 500 ký tự.';
        return '';
      }
    }
  ];

  function getProductFieldNodes(field) {
    return { input: document.getElementById(field.inputId), error: document.getElementById(field.errorId) };
  }

  function validateProductField(field, showError) {
    const nodes = getProductFieldNodes(field);
    if (!nodes.input) return true;
    const message = field.validate(nodes.input.value);
    const wrapper = nodes.input.closest('.field');
    const visible = showError !== false;
    if (wrapper) wrapper.classList.toggle('field--invalid', Boolean(message) && visible);
    if (visible) nodes.input.setAttribute('aria-invalid', message ? 'true' : 'false');
    if (nodes.error) nodes.error.textContent = message && visible ? message : '';
    return !message;
  }

  function clearProductFieldErrors() {
    productFields.forEach(function (field) {
      const nodes = getProductFieldNodes(field);
      if (!nodes.input) return;
      const wrapper = nodes.input.closest('.field');
      if (wrapper) wrapper.classList.remove('field--invalid');
      nodes.input.setAttribute('aria-invalid', 'false');
      if (nodes.error) nodes.error.textContent = '';
    });
  }

  function showProductFormError(message) {
    els.productFormError.textContent = message;
    els.productFormError.hidden = false;
  }

  function hideProductFormError() {
    els.productFormError.hidden = true;
    els.productFormError.textContent = '';
  }

  function updatePricePreview() {
    const preview = els.productPricePreview;
    const value = els.productPrice.value.trim();
    const price = Number(value);
    if (value && Number.isFinite(price) && price >= 1000) {
      preview.textContent = M.formatCurrency(price) + ' / sản phẩm';
      preview.classList.remove('is-empty');
    } else {
      preview.textContent = 'Nhập giá bán để xem trước.';
      preview.classList.add('is-empty');
    }
  }

  function updateDescriptionCounter() {
    els.productDescriptionHint.textContent = els.productDescription.value.length + '/500';
  }

  function resetProductFormUi() {
    clearProductFieldErrors();
    hideProductFormError();
    updatePricePreview();
    updateDescriptionCounter();
  }

  async function submitProductForm() {
    if (state.savingProduct) return;
    hideProductFormError();
    if (state.loading) {
      showProductFormError('Dữ liệu đang được tải. Vui lòng chờ một chút rồi thử lại.');
      return;
    }
    if (!state.loadedOnce) {
      showProductFormError('Chưa tải được danh mục từ Supabase. Hãy bấm “Thử lại” ở thông báo phía trên trước khi thêm sản phẩm.');
      return;
    }

    let firstInvalid = null;
    productFields.forEach(function (field) {
      const valid = validateProductField(field, true);
      if (!valid && !firstInvalid) firstInvalid = document.getElementById(field.inputId);
    });
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const categoryValue = els.productCategory.value;
    const category = state.categories.find(function (item) { return String(item.id) === String(categoryValue); });
    if (!category) {
      showProductFormError('Danh mục đã chọn không hợp lệ. Vui lòng chọn lại.');
      return;
    }

    const payload = {
      name: els.productName.value.trim().replace(/\s+/g, ' '),
      category_id: /^\d+$/.test(String(category.id)) ? Number(category.id) : category.id,
      price: Math.round(Number(els.productPrice.value.trim())),
      description: els.productDescription.value.trim(),
      image_url: els.productImageUrl.value.trim(),
      stock: Math.round(Number(els.productStock.value.trim())),
      is_featured: els.productFeatured.checked
    };

    state.savingProduct = true;
    els.addProductBtn.disabled = true;
    M.setButtonLoading(els.addProductBtn, true, 'Đang thêm sản phẩm…');

    try {
      const res = await M.supabase
        .from('products')
        .insert(payload)
        .select('id, category_id, name, price, description, image_url, stock, is_featured, created_at')
        .single();
      if (res.error) throw res.error;
      if (!res.data || res.data.id == null) throw new Error('Supabase không trả về sản phẩm vừa tạo.');

      const created = normalizeProduct(res.data);
      state.products.unshift(created);
      state.productsQuery = '';
      els.productSearchInput.value = '';

      updateTabCounts();
      renderProducts();
      els.addProductForm.reset();
      resetProductFormUi();
      els.productName.focus();
      M.showToast('Đã thêm “' + created.name + '” vào cửa hàng.', 'success');
    } catch (error) {
      console.error('Không thêm được sản phẩm:', error);
      showProductFormError(M.errorMessage(error, 'Không thể thêm sản phẩm lúc này. Vui lòng kiểm tra lại thông tin và thử lại.'));
    } finally {
      state.savingProduct = false;
      M.setButtonLoading(els.addProductBtn, false);
      els.addProductBtn.disabled = !state.loadedOnce;
    }
  }

  /* ---------- Xóa sản phẩm ---------- */

  function openDeleteConfirm(productId) {
    const product = state.products.find(function (item) { return String(item.id) === String(productId); });
    if (!product) {
      M.showToast('Không tìm thấy sản phẩm cần xóa.', 'error');
      return;
    }
    state.pendingDeleteId = String(product.id);
    els.confirmText.textContent = 'Bạn có chắc muốn xóa sản phẩm “' + product.name + '” khỏi cửa hàng? Thao tác này không thể hoàn tác.';
    M.openDialog(els.confirmDialog);
  }

  async function confirmDeleteProduct() {
    if (state.deleting) return;
    const product = state.products.find(function (item) { return String(item.id) === String(state.pendingDeleteId); });
    if (!product) {
      els.confirmDialog.close();
      return;
    }

    state.deleting = true;
    els.confirmDialog.dataset.busy = 'true';
    M.setButtonLoading(els.confirmDeleteBtn, true, 'Đang xóa…');

    try {
      const res = await M.supabase
        .from('products')
        .delete()
        .eq('id', product.id)
        .select('id');
      if (res.error) throw res.error;
      if (!Array.isArray(res.data) || res.data.length === 0) {
        const noDelete = new Error('Sản phẩm không còn tồn tại hoặc Supabase đang chặn thao tác xóa.');
        noDelete.code = 'NO_DELETE';
        throw noDelete;
      }

      state.products = state.products.filter(function (item) { return String(item.id) !== String(product.id); });
      updateTabCounts();
      renderProducts();
      M.showToast('Đã xóa “' + product.name + '” khỏi cửa hàng.', 'success');
    } catch (error) {
      console.error('Không xóa được sản phẩm:', error);
      let message;
      if (error && error.code === '23503') {
        message = 'Sản phẩm đã có trong đơn hàng nên không thể xóa. Bạn có thể đặt tồn kho về 0 để tạm ngừng bán.';
      } else if (error && error.code === 'NO_DELETE') {
        message = 'Không xóa được sản phẩm. Sản phẩm có thể không còn tồn tại hoặc Supabase đang chặn thao tác xóa.';
      } else {
        message = M.errorMessage(error, 'Không thể xóa sản phẩm lúc này. Vui lòng thử lại.');
      }
      M.showToast(message, 'error');
    } finally {
      state.deleting = false;
      state.pendingDeleteId = null;
      delete els.confirmDialog.dataset.busy;
      M.setButtonLoading(els.confirmDeleteBtn, false);
      if (els.confirmDialog.open) els.confirmDialog.close();
    }
  }

  /* ====================== Tabs ====================== */

  function setTab(tab, updateHash) {
    const target = tab === 'products' ? 'products' : 'orders';
    state.activeTab = target;

    [els.tabOrders, els.tabProducts].forEach(function (button) {
      const active = button.dataset.tab === target;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    });
    els.panelOrders.hidden = target !== 'orders';
    els.panelProducts.hidden = target !== 'products';

    if (updateHash && window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', '#' + target);
    }
  }

  function initTabs() {
    els.tabOrders.addEventListener('click', function () { setTab('orders', true); });
    els.tabProducts.addEventListener('click', function () { setTab('products', true); });
    els.adminTabs.addEventListener('keydown', function (event) {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(event.key) === -1) return;
      const tabs = [els.tabOrders, els.tabProducts];
      let index = tabs.indexOf(document.activeElement);
      if (index === -1) index = 0;
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      if (event.key === 'ArrowLeft') index = (index - 1 + tabs.length) % tabs.length;
      if (event.key === 'Home') index = 0;
      if (event.key === 'End') index = tabs.length - 1;
      event.preventDefault();
      tabs[index].focus();
      setTab(tabs[index].dataset.tab, true);
    });

    const initialHash = window.location.hash.replace('#', '').toLowerCase();
    setTab(initialHash === 'products' ? 'products' : 'orders', false);
  }

  /* ====================== Gắn sự kiện ====================== */

  function cacheElements() {
    els.globalAlert = document.getElementById('globalAlert');
    els.globalAlertText = document.getElementById('globalAlertText');
    els.retryAllBtn = document.getElementById('retryAllBtn');
    els.lastUpdated = document.getElementById('lastUpdated');
    els.refreshAllBtn = document.getElementById('refreshAllBtn');
    els.tabOrders = document.getElementById('tabOrders');
    els.tabProducts = document.getElementById('tabProducts');
    els.tabOrdersCount = document.getElementById('tabOrdersCount');
    els.tabProductsCount = document.getElementById('tabProductsCount');
    els.adminTabs = document.querySelector('.admin-tabs');
    els.panelOrders = document.getElementById('panelOrders');
    els.panelProducts = document.getElementById('panelProducts');
    els.ordersContent = document.getElementById('ordersContent');
    els.productsContent = document.getElementById('productsContent');
    els.orderSearchInput = document.getElementById('orderSearchInput');
    els.orderStatusFilter = document.getElementById('orderStatusFilter');
    els.reloadOrdersBtn = document.getElementById('reloadOrdersBtn');
    els.productSearchInput = document.getElementById('productSearchInput');
    els.productListCount = document.getElementById('productListCount');
    els.addProductForm = document.getElementById('addProductForm');
    els.addProductBtn = document.getElementById('addProductBtn');
    els.productFormError = document.getElementById('productFormError');
    els.productName = document.getElementById('productName');
    els.productCategory = document.getElementById('productCategory');
    els.productPrice = document.getElementById('productPrice');
    els.productStock = document.getElementById('productStock');
    els.productImageUrl = document.getElementById('productImageUrl');
    els.productDescription = document.getElementById('productDescription');
    els.productFeatured = document.getElementById('productFeatured');
    els.productPricePreview = document.getElementById('productPricePreview');
    els.productDescriptionHint = document.getElementById('productDescriptionHint');
    els.confirmDialog = document.getElementById('confirmDialog');
    els.confirmText = document.getElementById('confirmText');
    els.confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
  }

  function bindEvents() {
    els.retryAllBtn.addEventListener('click', loadAll);
    els.refreshAllBtn.addEventListener('click', loadAll);
    els.reloadOrdersBtn.addEventListener('click', loadAll);

    // Tìm / lọc đơn hàng
    let orderTimer = null;
    els.orderSearchInput.addEventListener('input', function () {
      window.clearTimeout(orderTimer);
      orderTimer = window.setTimeout(function () {
        state.ordersQuery = els.orderSearchInput.value;
        renderOrders();
      }, 150);
    });
    els.orderStatusFilter.addEventListener('change', function () {
      state.ordersStatus = els.orderStatusFilter.value;
      renderOrders();
    });

    els.ordersContent.addEventListener('click', function (event) {
      if (event.target.closest('[data-admin-retry]')) {
        loadAll();
      } else if (event.target.closest('[data-admin-clear-orders]')) {
        state.ordersQuery = '';
        state.ordersStatus = 'all';
        els.orderSearchInput.value = '';
        els.orderStatusFilter.value = 'all';
        renderOrders();
      } else if (event.target.closest('[data-admin-open-shop]')) {
        window.location.href = 'index.html';
      }
    });

    els.ordersContent.addEventListener('change', function (event) {
      const select = event.target.closest('[data-order-status]');
      if (select) updateOrderStatus(select.dataset.orderId, select.value, select);
    });

    // Sản phẩm
    let productTimer = null;
    els.productSearchInput.addEventListener('input', function () {
      window.clearTimeout(productTimer);
      productTimer = window.setTimeout(function () {
        state.productsQuery = els.productSearchInput.value;
        renderProducts();
      }, 150);
    });

    els.productsContent.addEventListener('click', function (event) {
      if (event.target.closest('[data-admin-retry]')) {
        loadAll();
        return;
      }
      if (event.target.closest('[data-admin-clear-products]')) {
        state.productsQuery = '';
        els.productSearchInput.value = '';
        renderProducts();
        els.productSearchInput.focus();
        return;
      }
      if (event.target.closest('[data-admin-focus-form]')) {
        els.productName.focus();
        els.addProductForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const deleteBtn = event.target.closest('[data-delete-product]');
      if (deleteBtn) openDeleteConfirm(deleteBtn.dataset.deleteProduct);
    });

    // Form thêm sản phẩm
    els.addProductForm.addEventListener('submit', function (event) {
      event.preventDefault();
      submitProductForm();
    });
    els.addProductForm.addEventListener('input', function (event) {
      const target = event.target;
      if (target === els.productPrice) updatePricePreview();
      if (target === els.productDescription) updateDescriptionCounter();
      const field = productFields.find(function (item) { return item.inputId === target.id; });
      if (field && target.closest('.field') && target.closest('.field').classList.contains('field--invalid')) {
        validateProductField(field, true);
      }
    });
    els.addProductForm.addEventListener('change', function (event) {
      if (event.target === els.productCategory) {
        validateProductField(productFields[1], true);
      }
    });
    els.addProductForm.addEventListener('focusout', function (event) {
      const field = productFields.find(function (item) { return item.inputId === event.target.id; });
      if (field) validateProductField(field, true);
    });
    els.addProductForm.addEventListener('reset', function () {
      window.setTimeout(resetProductFormUi, 0);
    });

    // Hộp thoại xóa
    M.bindDialogBasics(els.confirmDialog);
    els.confirmDeleteBtn.addEventListener('click', confirmDeleteProduct);
    els.confirmDialog.addEventListener('close', function () {
      if (!state.deleting) state.pendingDeleteId = null;
    });
  }

  function init() {
    cacheElements();
    initTabs();
    bindEvents();
    loadAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
