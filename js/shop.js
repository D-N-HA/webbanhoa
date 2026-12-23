/**
 * Mây Hoa – Trang bán hàng
 * Tải danh mục + sản phẩm từ Supabase, lọc/tìm kiếm, giỏ hàng và đặt hàng.
 */
(function () {
  'use strict';

  const M = window.MayHoa;
  if (!M) return;

  const CART_KEY = 'mayhoa_cart_v1';
  const PAGE_SIZE = 6;
  const MAX_MESSAGE_LENGTH = 200;

  const els = {};
  const state = {
    categories: [],
    products: [],
    loading: true,
    loadError: '',
    filters: { category: 'all', search: '', sort: 'featured' },
    visibleCount: PAGE_SIZE,
    cart: [],
    activeProductId: null,
    modalQty: 1,
    submitting: false
  };

  /* ====================== Tiện ích dữ liệu ====================== */

  function getProduct(id) {
    return state.products.find(function (product) { return String(product.id) === String(id); }) || null;
  }

  function normalizeProduct(row) {
    return {
      id: row.id,
      category_id: row.category_id,
      name: String(row.name == null ? 'Hoa tươi' : row.name),
      price: Math.max(0, Math.round(M.toNumber(row.price, 0))),
      description: String(row.description == null ? '' : row.description),
      image_url: String(row.image_url == null ? '' : row.image_url),
      stock: Math.max(0, Math.floor(M.toNumber(row.stock, 0))),
      is_featured: Boolean(row.is_featured)
    };
  }

  function getCategoryName(categoryId) {
    const category = state.categories.find(function (item) { return String(item.id) === String(categoryId); });
    return category ? category.name : 'Hoa tươi';
  }

  function productDescription(product) {
    return product.description.trim() || 'Hoa tươi được Mây Hoa tuyển chọn mỗi sáng và gói quà chỉn chu trước khi trao đi.';
  }

  function getCartLines() {
    return state.cart.map(function (item) {
      const product = getProduct(item.productId);
      if (!product) return null;
      const quantity = Math.min(Math.max(1, Math.round(M.toNumber(item.quantity, 1))), product.stock);
      if (quantity <= 0 || product.stock <= 0) return null;
      return { product: product, quantity: quantity, total: product.price * quantity };
    }).filter(Boolean);
  }

  function cartTotals(lines) {
    return lines.reduce(function (acc, line) {
      acc.quantity += line.quantity;
      acc.amount += line.total;
      return acc;
    }, { quantity: 0, amount: 0 });
  }

  /* ====================== Giỏ hàng (localStorage) ====================== */

  function loadCart() {
    try {
      const raw = window.localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.map(function (item) {
        const quantity = Math.max(1, Math.floor(M.toNumber(item && item.quantity, 1)));
        return { productId: String(item && item.productId != null ? item.productId : ''), quantity: quantity };
      }).filter(function (item) { return item.productId && item.productId !== 'undefined' && item.productId !== 'null'; });
    } catch (error) {
      return [];
    }
  }

  function saveCart() {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    } catch (error) {
      // Trình duyệt chặn localStorage: giỏ hàng vẫn hoạt động trong phiên hiện tại.
    }
  }

  function sanitizeCart() {
    const next = [];
    state.cart.forEach(function (item) {
      const product = getProduct(item.productId);
      if (!product || product.stock <= 0) return;
      const quantity = Math.min(Math.max(1, item.quantity), product.stock);
      const existing = next.find(function (entry) { return entry.productId === String(product.id); });
      if (existing) existing.quantity = Math.min(product.stock, existing.quantity + quantity);
      else next.push({ productId: String(product.id), quantity: quantity });
    });
    state.cart = next;
    saveCart();
  }

  function updateCartIndicators(bump) {
    const lines = getCartLines();
    const totals = cartTotals(lines);

    document.querySelectorAll('[data-cart-count]').forEach(function (el) {
      el.textContent = String(totals.quantity);
    });
    document.querySelectorAll('.cart-count').forEach(function (el) {
      el.classList.toggle('is-empty', totals.quantity === 0);
      if (bump && totals.quantity > 0) {
        el.classList.remove('is-bumping');
        void el.offsetWidth;
        el.classList.add('is-bumping');
      }
    });
    if (els.cartTitleCount) {
      els.cartTitleCount.textContent = state.loading
        ? 'Đang tải giỏ hoa…'
        : (totals.quantity > 0 ? totals.quantity + ' sản phẩm' : '0 sản phẩm');
    }
    if (els.mobileCartBar) {
      els.mobileCartBar.hidden = totals.quantity === 0 || state.loading || Boolean(state.loadError);
    }
    if (els.mobileCartTotal) {
      els.mobileCartTotal.textContent = M.formatCurrency(totals.amount);
    }
    document.body.classList.toggle('has-mobile-cart', totals.quantity > 0);
  }

  /* ====================== Trạng thái rỗng / lỗi ====================== */

  const ICONS = {
    flower: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21V10"/><path d="M12 15c-3.8-.5-6.2-2.8-7-7 3.8.5 6.2 2.8 7 7Z"/><path d="M12 11c3.8-.5 6.2-2.8 7-7-3.8.5-6.2 2.8-7 7Z"/><circle cx="12" cy="6" r="2.5"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.2 4.2"/></svg>',
    bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 8.5h13l1 11.5h-15l1-11.5Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 10.5 3.75 3.75 0 0 1 17.5 18H7Z"/><path d="M12 13v5M9.5 15.5 12 13l2.5 2.5"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-9.6A4 4 0 0 1 12 7.4a4 4 0 0 1 7 3C19 15.6 12 20 12 20Z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M10 11v5M14 11v5"/></svg>',
    bagPlus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 8.5h13l1 11.5h-15l1-11.5Z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/><path d="M12 12v5M9.5 14.5h5"/></svg>',
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'
  };

  function emptyStateHtml(options) {
    return '<div class="empty-state">' +
      '<span class="empty-state__icon">' + (options.icon || ICONS.flower) + '</span>' +
      '<h3>' + M.escapeHtml(options.title) + '</h3>' +
      '<p>' + M.escapeHtml(options.text) + '</p>' +
      (options.action ? '<button class="btn btn--primary" type="button" ' + options.action.attrs + '>' + M.escapeHtml(options.action.label) + ICONS.arrow + '</button>' : '') +
      '</div>';
  }

  function showCatalogError(message) {
    state.loadError = message;
    els.productGrid.hidden = true;
    els.productGrid.innerHTML = '';
    els.productGrid.setAttribute('aria-busy', 'false');
    els.productCount.textContent = 'Chưa thể tải bộ sưu tập';
    els.loadMoreBtn.hidden = true;
    els.resetFiltersBtn.hidden = true;
    els.catalogStatus.innerHTML = emptyStateHtml({
      icon: ICONS.cloud,
      title: 'Chưa tải được bộ sưu tập hoa',
      text: message,
      action: { label: 'Thử tải lại', attrs: 'data-retry-catalog' }
    });
    renderCart();
    updateCartIndicators();
  }

  /* ====================== Tải dữ liệu từ Supabase ====================== */

  function renderSkeletons(count) {
    let html = '';
    for (let i = 0; i < count; i += 1) {
      html += '<div class="product-card skeleton-card" aria-hidden="true">' +
        '<div class="skeleton skeleton-card__media"></div>' +
        '<div class="skeleton skeleton-card__line skeleton-card__line--sm"></div>' +
        '<div class="skeleton skeleton-card__line skeleton-card__line--md"></div>' +
        '<div class="skeleton skeleton-card__line skeleton-card__line--lg"></div>' +
        '<div class="skeleton-card__foot"><div class="skeleton skeleton-card__line"></div><div class="skeleton skeleton-card__circle"></div></div>' +
        '</div>';
    }
    els.productGrid.innerHTML = html;
  }

  async function loadCatalog() {
    state.loading = true;
    state.loadError = '';
    els.catalogStatus.innerHTML = '';
    els.productGrid.hidden = false;
    els.productGrid.setAttribute('aria-busy', 'true');
    els.loadMoreBtn.hidden = true;
    els.resetFiltersBtn.hidden = true;
    els.productCount.textContent = 'Đang tải bộ sưu tập…';
    renderSkeletons(PAGE_SIZE);
    renderCart();
    updateCartIndicators();

    if (!M.isConfigured) {
      state.loading = false;
      showCatalogError(M.configError || 'Chưa cấu hình kết nối Supabase trong file config.js.');
      return;
    }

    try {
      const responses = await Promise.all([
        M.supabase.from('categories').select('id, name, description').order('id', { ascending: true }),
        M.supabase.from('products')
          .select('id, category_id, name, price, description, image_url, stock, is_featured, created_at')
          .order('is_featured', { ascending: false })
          .order('created_at', { ascending: false })
      ]);

      const categoriesRes = responses[0];
      const productsRes = responses[1];
      if (categoriesRes.error) throw categoriesRes.error;
      if (productsRes.error) throw productsRes.error;

      state.categories = (categoriesRes.data || []).map(function (row) {
        return { id: row.id, name: String(row.name == null ? '' : row.name), description: String(row.description == null ? '' : row.description) };
      }).filter(function (row) { return row.name; });

      state.products = (productsRes.data || []).map(normalizeProduct);
      state.loading = false;

      if (state.filters.category !== 'all' && !state.categories.some(function (c) { return String(c.id) === String(state.filters.category); })) {
        state.filters.category = 'all';
      }

      sanitizeCart();
      renderCategoryChips();
      renderProducts();
      renderCart();
      updateCartIndicators();
    } catch (error) {
      console.error('Không tải được dữ liệu Supabase:', error);
      state.loading = false;
      showCatalogError(M.errorMessage(error, 'Không thể kết nối Supabase để tải danh sách hoa. Vui lòng thử lại.'));
    }
  }

  /* ====================== Danh mục, tìm kiếm, sản phẩm ====================== */

  function renderCategoryChips() {
    const allCount = state.products.length;
    let html = '<button class="chip' + (state.filters.category === 'all' ? ' is-active' : '') + '" type="button" data-category="all" aria-pressed="' + (state.filters.category === 'all') + '">Tất cả<span class="chip__count">' + allCount + '</span></button>';
    state.categories.forEach(function (category) {
      const id = String(category.id);
      const active = String(state.filters.category) === id;
      const count = state.products.filter(function (product) { return String(product.category_id) === id; }).length;
      html += '<button class="chip' + (active ? ' is-active' : '') + '" type="button" data-category="' + M.escapeHtml(id) + '" aria-pressed="' + active + '">' +
        M.escapeHtml(category.name) + '<span class="chip__count">' + count + '</span></button>';
    });
    els.categoryChips.innerHTML = html;
  }

  function getFilteredProducts() {
    let list = state.products.slice();
    const category = state.filters.category;
    const query = M.normalizeText(state.filters.search);

    if (category !== 'all') {
      list = list.filter(function (product) { return String(product.category_id) === String(category); });
    }
    if (query) {
      list = list.filter(function (product) { return M.normalizeText(product.name).includes(query); });
    }

    switch (state.filters.sort) {
      case 'price-asc':
        list.sort(function (a, b) { return a.price - b.price; });
        break;
      case 'price-desc':
        list.sort(function (a, b) { return b.price - a.price; });
        break;
      case 'name':
        list.sort(function (a, b) { return a.name.localeCompare(b.name, 'vi'); });
        break;
      default:
        // Giữ thứ tự nổi bật trước do Supabase trả về.
        break;
    }
    return list;
  }

  function productCardHtml(product) {
    const idAttr = M.escapeHtml(String(product.id));
    const name = M.escapeHtml(product.name);
    const soldOut = product.stock <= 0;
    const image = M.escapeHtml(M.safeImageUrl(product.image_url));
    const category = M.escapeHtml(getCategoryName(product.category_id));
    const description = M.escapeHtml(M.truncate(productDescription(product), 130));
    const price = M.formatCurrency(product.price);

    return '<article class="product-card" data-product-card="' + idAttr + '">' +
      '<div class="product-card__media">' +
        '<img src="' + image + '" alt="' + name + '" width="600" height="750" loading="lazy" decoding="async">' +
        (product.is_featured && !soldOut ? '<span class="product-card__badge">' + ICONS.heart + 'Được yêu thích</span>' : '') +
        (soldOut ? '<span class="product-card__soldout"><span>Tạm hết hàng</span></span>' : '') +
        (!soldOut ? '<button class="quick-view" type="button" data-open-product="' + idAttr + '" tabindex="-1">Xem nhanh</button>' : '') +
      '</div>' +
      '<div class="product-card__body">' +
        '<span class="product-card__cat">' + category + '</span>' +
        '<h3 class="product-card__title"><button type="button" data-open-product="' + idAttr + '">' + name + '</button></h3>' +
        '<p class="product-card__desc">' + description + '</p>' +
        '<div class="product-card__footer">' +
          '<span class="product-card__price">' + price + '</span>' +
          '<button class="add-btn" type="button" data-add-product="' + idAttr + '" aria-label="' + (soldOut ? 'Sản phẩm đã hết hàng' : 'Thêm ' + name + ' vào giỏ hoa') + '"' + (soldOut ? ' disabled' : '') + '>' + ICONS.plus + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderProducts() {
    if (state.loading || state.loadError) return;

    const filtered = getFilteredProducts();
    const shown = filtered.slice(0, state.visibleCount);
    const hasFilter = state.filters.category !== 'all' || state.filters.search.trim() !== '' || state.filters.sort !== 'featured';

    els.resetFiltersBtn.hidden = !hasFilter;
    els.catalogStatus.innerHTML = '';
    els.productGrid.setAttribute('aria-busy', 'false');

    if (filtered.length === 0) {
      els.productGrid.hidden = true;
      els.productGrid.innerHTML = '';
      els.loadMoreBtn.hidden = true;
      els.productCount.textContent = 'Không tìm thấy sản phẩm phù hợp';

      const keyword = state.filters.search.trim();
      if (keyword) {
        els.catalogStatus.innerHTML = emptyStateHtml({
          icon: ICONS.search,
          title: 'Chưa tìm thấy bó hoa nào',
          text: 'Không có sản phẩm nào khớp với “' + keyword + '”. Hãy thử từ khóa ngắn hơn hoặc chọn danh mục khác nhé.',
          action: { label: 'Xem tất cả hoa', attrs: 'data-reset-filters' }
        });
      } else if (state.filters.category !== 'all') {
        els.catalogStatus.innerHTML = emptyStateHtml({
          icon: ICONS.flower,
          title: 'Danh mục này đang được chuẩn bị',
          text: 'Mây Hoa chưa có sản phẩm trong danh mục bạn chọn. Hãy xem những bó hoa khác nhé.',
          action: { label: 'Xem tất cả hoa', attrs: 'data-reset-filters' }
        });
      } else {
        els.catalogStatus.innerHTML = emptyStateHtml({
          icon: ICONS.flower,
          title: 'Bộ sưu tập đang được cập nhật',
          text: 'Mây Hoa sẽ sớm bổ sung những bó hoa mới. Bạn quay lại sau nhé.'
        });
      }
      return;
    }

    els.productGrid.hidden = false;
    els.productGrid.innerHTML = shown.map(productCardHtml).join('');
    els.loadMoreBtn.hidden = filtered.length <= shown.length;
    els.productCount.innerHTML = 'Hiển thị <strong>' + shown.length + '</strong> trong <strong>' + filtered.length + '</strong> sản phẩm';
  }

  function resetFilters() {
    state.filters = { category: 'all', search: '', sort: 'featured' };
    state.visibleCount = PAGE_SIZE;
    els.searchInput.value = '';
    els.searchClear.hidden = true;
    els.sortSelect.value = 'featured';
    renderCategoryChips();
    renderProducts();
  }

  /* ====================== Chi tiết sản phẩm ====================== */

  function stockInfo(stock) {
    if (stock <= 0) return { tone: 'out', text: 'Tạm hết hàng' };
    if (stock <= 5) return { tone: 'low', text: 'Chỉ còn ' + stock + ' sản phẩm' };
    return { tone: 'in', text: 'Còn ' + stock + ' sản phẩm, sẵn sàng giao' };
  }

  function openProduct(productId) {
    const product = getProduct(productId);
    if (!product) {
      M.showToast('Không tìm thấy sản phẩm này. Có thể sản phẩm đã được cập nhật.', 'error');
      return;
    }
    state.activeProductId = String(product.id);
    state.modalQty = 1;
    renderProductModal();
    M.openDialog(els.productDialog);
  }

  function renderProductModal() {
    const product = getProduct(state.activeProductId);
    if (!product) return;
    const soldOut = product.stock <= 0;
    const stock = stockInfo(product.stock);
    const name = M.escapeHtml(product.name);
    state.modalQty = Math.min(Math.max(1, state.modalQty), Math.max(1, product.stock));

    els.productDialogContent.innerHTML =
      '<div class="product-modal">' +
        '<div class="product-modal__media">' +
          '<img src="' + M.escapeHtml(M.safeImageUrl(product.image_url)) + '" alt="' + name + '" width="900" height="1100">' +
        '</div>' +
        '<div class="product-modal__body">' +
          '<span class="product-modal__cat">' + M.escapeHtml(getCategoryName(product.category_id)) + '</span>' +
          '<h2 class="product-modal__title" id="productDialogTitle">' + name + '</h2>' +
          '<div class="product-modal__price">' + M.formatCurrency(product.price) + '</div>' +
          '<span class="product-modal__stock product-modal__stock--' + stock.tone + '">' + M.escapeHtml(stock.text) + '</span>' +
          '<p class="product-modal__desc">' + M.escapeHtml(productDescription(product)) + '</p>' +
          '<ul class="product-modal__perks">' +
            '<li>' + ICONS.check + 'Hoa tươi được tuyển chọn và cắm mới trong ngày</li>' +
            '<li>' + ICONS.check + 'Gói giấy lụa, ruy băng lụa và thiệp viết tay miễn phí</li>' +
            '<li>' + ICONS.check + 'Giao đúng ngày bạn chọn khi đặt hàng</li>' +
          '</ul>' +
          '<div class="product-modal__buy">' +
            '<div class="qty-stepper" role="group" aria-label="Chọn số lượng">' +
              '<button type="button" data-modal-qty-step="-1" aria-label="Giảm số lượng"' + (soldOut || state.modalQty <= 1 ? ' disabled' : '') + '>' + ICONS.minus + '</button>' +
              '<output data-modal-qty aria-live="polite">' + state.modalQty + '</output>' +
              '<button type="button" data-modal-qty-step="1" aria-label="Tăng số lượng"' + (soldOut || state.modalQty >= product.stock ? ' disabled' : '') + '>' + ICONS.plus + '</button>' +
            '</div>' +
            '<button class="btn btn--primary" type="button" data-modal-add' + (soldOut ? ' disabled' : '') + '>' + ICONS.bagPlus + '<span>' + (soldOut ? 'Tạm hết hàng' : 'Thêm vào giỏ') + '</span>' + (soldOut ? '' : '<span class="btn__total" data-modal-total>' + M.formatCurrency(product.price * state.modalQty) + '</span>') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  function updateModalQtyUi() {
    const product = getProduct(state.activeProductId);
    if (!product) return;
    const soldOut = product.stock <= 0;
    const qtyEl = els.productDialogContent.querySelector('[data-modal-qty]');
    const minusBtn = els.productDialogContent.querySelector('[data-modal-qty-step="-1"]');
    const plusBtn = els.productDialogContent.querySelector('[data-modal-qty-step="1"]');
    const totalEl = els.productDialogContent.querySelector('[data-modal-total]');
    if (qtyEl) qtyEl.textContent = String(state.modalQty);
    if (minusBtn) minusBtn.disabled = soldOut || state.modalQty <= 1;
    if (plusBtn) plusBtn.disabled = soldOut || state.modalQty >= product.stock;
    if (totalEl) totalEl.textContent = M.formatCurrency(product.price * state.modalQty);
  }

  /* ====================== Giỏ hàng: thêm, sửa, xóa ====================== */

  function addToCart(productId, quantity) {
    const product = getProduct(productId);
    const amount = Math.max(1, Math.floor(M.toNumber(quantity, 1)));
    if (!product || product.stock <= 0) {
      M.showToast('Bó hoa này đang tạm hết hàng. Bạn chọn bó hoa khác nhé.', 'error');
      return false;
    }
    const existing = state.cart.find(function (item) { return item.productId === String(product.id); });
    const current = existing ? existing.quantity : 0;
    if (current >= product.stock) {
      M.showToast('Bạn đã thêm tối đa ' + product.stock + ' sản phẩm cho bó hoa này.', 'info');
      return false;
    }

    const next = Math.min(current + amount, product.stock);
    if (existing) existing.quantity = next;
    else state.cart.push({ productId: String(product.id), quantity: next });

    saveCart();
    renderCart();
    updateCartIndicators(true);

    if (current + amount > product.stock) {
      M.showToast('Chỉ còn ' + product.stock + ' sản phẩm. Giỏ hoa đã được điều chỉnh số lượng tối đa.', 'info');
    } else {
      M.showToast('Đã thêm “' + product.name + '” vào giỏ hoa.', 'success');
    }
    return true;
  }

  function changeCartQuantity(productId, delta) {
    const item = state.cart.find(function (entry) { return entry.productId === String(productId); });
    const product = getProduct(productId);
    if (!item || !product) return;
    const next = item.quantity + delta;
    if (next <= 0) return;
    if (next > product.stock) {
      M.showToast('Chỉ còn ' + product.stock + ' sản phẩm cho bó hoa này.', 'info');
      return;
    }
    item.quantity = next;
    saveCart();
    renderCart();
    updateCartIndicators(false);
  }

  function removeCartItem(productId) {
    const product = getProduct(productId);
    const before = state.cart.length;
    state.cart = state.cart.filter(function (entry) { return entry.productId !== String(productId); });
    if (state.cart.length === before) return;
    saveCart();
    renderCart();
    updateCartIndicators(false);
    M.showToast(product ? 'Đã xóa “' + product.name + '” khỏi giỏ hoa.' : 'Đã xóa sản phẩm khỏi giỏ hoa.', 'info');
  }

  function renderCart() {
    if (!els.cartContent) return;

    if (state.loading) {
      els.cartContent.innerHTML = '<div class="cart-empty"><span class="cart-empty__icon"><span class="spinner"></span></span><h3>Đang tải giỏ hoa…</h3><p>Mây Hoa đang kiểm tra các bó hoa bạn đã chọn.</p></div>';
      return;
    }

    if (state.loadError) {
      els.cartContent.innerHTML = '<div class="cart-empty">' +
        '<span class="cart-empty__icon">' + ICONS.cloud + '</span>' +
        '<h3>Chưa tải được giỏ hoa</h3>' +
        '<p>' + M.escapeHtml(state.loadError) + '</p>' +
        '<button class="btn btn--primary" type="button" data-cart-action="retry">Thử tải lại</button>' +
        '</div>';
      return;
    }

    const lines = getCartLines();
    const totals = cartTotals(lines);

    if (lines.length === 0) {
      els.cartContent.innerHTML = '<div class="cart-empty">' +
        '<span class="cart-empty__icon">' + ICONS.bag + '</span>' +
        '<h3>Giỏ hoa đang chờ bạn chọn.</h3>' +
        '<p>Hãy chọn một bó hoa thật hợp với khoảnh khắc hôm nay. Mây Hoa sẽ gói quà và viết thiệp thật chỉn chu.</p>' +
        '<button class="btn btn--primary" type="button" data-cart-action="browse">Khám phá bộ sưu tập' + ICONS.arrow + '</button>' +
        '</div>';
      return;
    }

    const itemsHtml = lines.map(function (line) {
      const product = line.product;
      const idAttr = M.escapeHtml(String(product.id));
      const name = M.escapeHtml(product.name);
      return '<article class="cart-item" data-cart-item="' + idAttr + '">' +
        '<img class="cart-item__img" src="' + M.escapeHtml(M.safeImageUrl(product.image_url)) + '" alt="' + name + '" width="80" height="98" loading="lazy">' +
        '<div class="cart-item__body">' +
          '<div class="cart-item__top">' +
            '<button class="cart-item__name" type="button" data-open-product="' + idAttr + '">' + name + '</button>' +
            '<button class="cart-item__remove" type="button" data-cart-action="remove" aria-label="Xóa ' + name + ' khỏi giỏ hoa">' + ICONS.trash + '</button>' +
          '</div>' +
          '<span class="cart-item__unit">' + M.formatCurrency(product.price) + ' / sản phẩm</span>' +
          (product.stock <= 5 ? '<span class="cart-item__stock-note">Chỉ còn ' + product.stock + ' sản phẩm</span>' : '') +
          '<div class="cart-item__bottom">' +
            '<div class="qty-stepper qty-stepper--sm" role="group" aria-label="Số lượng ' + name + '">' +
              '<button type="button" data-cart-action="decrease" aria-label="Giảm số lượng"' + (line.quantity <= 1 ? ' disabled' : '') + '>' + ICONS.minus + '</button>' +
              '<span aria-live="polite">' + line.quantity + '</span>' +
              '<button type="button" data-cart-action="increase" aria-label="Tăng số lượng"' + (line.quantity >= product.stock ? ' disabled' : '') + '>' + ICONS.plus + '</button>' +
            '</div>' +
            '<span class="cart-item__total">' + M.formatCurrency(line.total) + '</span>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    els.cartContent.innerHTML = '<div class="cart-list">' + itemsHtml + '</div>' +
      '<div class="cart-summary">' +
        '<div class="cart-summary__row"><span>Tạm tính (' + totals.quantity + ' sản phẩm)</span><span>' + M.formatCurrency(totals.amount) + '</span></div>' +
        '<div class="cart-summary__row"><span>Thiệp viết tay</span><span class="free-tag">Miễn phí</span></div>' +
        '<div class="cart-summary__row cart-summary__row--total"><span>Tổng thanh toán</span><strong>' + M.formatCurrency(totals.amount) + '</strong></div>' +
        '<button class="btn btn--primary btn--full" type="button" data-cart-action="checkout">Tiến hành đặt hoa' + ICONS.arrow + '</button>' +
        '<p class="cart-summary__note">' + ICONS.lock + 'Thiệp viết tay miễn phí · Không phát sinh phí ẩn</p>' +
        '<button class="cart-summary__continue" type="button" data-cart-action="browse">Tiếp tục chọn hoa</button>' +
      '</div>';
  }

  /* ====================== Checkout: hiển thị + kiểm tra ====================== */

  const checkoutFields = [
    {
      name: 'customer_name', inputId: 'customerName', errorId: 'customerNameError',
      validate: function (value) {
        const text = value.trim();
        if (!text) return 'Vui lòng nhập họ và tên người đặt.';
        if (text.length < 2) return 'Họ tên cần có ít nhất 2 ký tự.';
        if (text.length > 80) return 'Họ tên không được vượt quá 80 ký tự.';
        return '';
      }
    },
    {
      name: 'phone', inputId: 'customerPhone', errorId: 'customerPhoneError',
      validate: function (value) {
        const digits = value.trim().replace(/[\s.\-()]/g, '');
        if (!digits) return 'Vui lòng nhập số điện thoại để Mây Hoa liên hệ xác nhận.';
        if (!/^(0\d{9}|\+84\d{9})$/.test(digits)) return 'Số điện thoại chưa đúng. Vui lòng nhập 10 số bắt đầu bằng 0 hoặc +84.';
        return '';
      }
    },
    {
      name: 'address', inputId: 'customerAddress', errorId: 'customerAddressError',
      validate: function (value) {
        const text = value.trim();
        if (!text) return 'Vui lòng nhập địa chỉ nhận hoa.';
        if (text.length < 8) return 'Địa chỉ cần chi tiết hơn (ít nhất 8 ký tự).';
        if (text.length > 240) return 'Địa chỉ không được vượt quá 240 ký tự.';
        return '';
      }
    },
    {
      name: 'delivery_date', inputId: 'deliveryDate', errorId: 'deliveryDateError',
      validate: function (value) {
        if (!value) return 'Vui lòng chọn ngày giao hoa.';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Ngày giao hoa không hợp lệ.';
        const today = M.getTodayISO();
        if (value < today) return 'Ngày giao hoa không được trước ngày hôm nay.';
        if (value > M.addDaysISO(90)) return 'Mây Hoa nhận đặt hoa trước tối đa 90 ngày.';
        return '';
      }
    },
    {
      name: 'card_message', inputId: 'cardMessage', errorId: 'cardMessageError',
      validate: function (value) {
        if (value.length > MAX_MESSAGE_LENGTH) return 'Lời chúc trên thiệp tối đa ' + MAX_MESSAGE_LENGTH + ' ký tự.';
        return '';
      }
    }
  ];

  function getFieldElements(field) {
    return {
      input: document.getElementById(field.inputId),
      error: document.getElementById(field.errorId)
    };
  }

  function validateField(field, showError) {
    const nodes = getFieldElements(field);
    if (!nodes.input) return true;
    const message = field.validate(nodes.input.value);
    const wrapper = nodes.input.closest('.field');
    const visible = showError !== false;
    if (wrapper) wrapper.classList.toggle('field--invalid', Boolean(message) && visible);
    if (visible) nodes.input.setAttribute('aria-invalid', message ? 'true' : 'false');
    if (nodes.error) nodes.error.textContent = message && visible ? message : '';
    return !message;
  }

  function clearFieldErrors() {
    checkoutFields.forEach(function (field) {
      const nodes = getFieldElements(field);
      if (!nodes.input) return;
      const wrapper = nodes.input.closest('.field');
      if (wrapper) wrapper.classList.remove('field--invalid');
      nodes.input.setAttribute('aria-invalid', 'false');
      if (nodes.error) nodes.error.textContent = '';
    });
  }

  function updateMessageCounter() {
    const counter = document.getElementById('cardMessageCounter');
    const message = document.getElementById('cardMessage');
    if (!counter || !message) return;
    counter.textContent = message.value.length + '/' + MAX_MESSAGE_LENGTH;
  }

  function setDeliveryConstraints() {
    const dateInput = document.getElementById('deliveryDate');
    const hint = document.getElementById('deliveryDateHint');
    if (!dateInput) return;
    const today = M.getTodayISO();
    const max = M.addDaysISO(90);
    dateInput.min = today;
    dateInput.max = max;
    if (dateInput.value && (dateInput.value < today || dateInput.value > max)) dateInput.value = '';
    if (hint) hint.textContent = 'Chọn từ hôm nay (' + M.formatShortDateVN(today) + ') đến ' + M.formatShortDateVN(max) + '.';
  }

  function showFormError(message) {
    if (!els.checkoutFormError) return;
    els.checkoutFormError.textContent = message;
    els.checkoutFormError.hidden = false;
  }

  function hideFormError() {
    if (!els.checkoutFormError) return;
    els.checkoutFormError.hidden = true;
    els.checkoutFormError.textContent = '';
  }

  function setSubmitTotal(amount) {
    const totalEl = document.getElementById('checkoutSubmitTotal');
    if (totalEl) totalEl.textContent = amount > 0 ? M.formatCurrency(amount) : '';
  }

  function renderCheckoutSummary() {
    const lines = getCartLines();
    const totals = cartTotals(lines);
    els.checkoutSummaryItems.innerHTML = lines.map(function (line) {
      const name = M.escapeHtml(line.product.name);
      return '<div class="summary-item">' +
        '<img src="' + M.escapeHtml(M.safeImageUrl(line.product.image_url)) + '" alt="' + name + '" width="52" height="62" loading="lazy">' +
        '<div class="summary-item__info"><strong>' + name + '</strong><small>Số lượng: ' + line.quantity + ' × ' + M.formatCurrency(line.product.price) + '</small></div>' +
        '<span class="summary-item__price">' + M.formatCurrency(line.total) + '</span>' +
      '</div>';
    }).join('');
    document.getElementById('checkoutSubtotal').textContent = M.formatCurrency(totals.amount);
    document.getElementById('checkoutGrandTotal').textContent = M.formatCurrency(totals.amount);
    setSubmitTotal(totals.amount);
  }

  function startCheckout() {
    if (state.loading) {
      M.showToast('Mây Hoa đang tải giỏ hoa, bạn chờ một chút nhé.', 'info');
      return;
    }
    if (state.loadError) return;
    const lines = getCartLines();
    if (lines.length === 0) {
      renderCart();
      M.showToast('Giỏ hoa của bạn đang trống.', 'info');
      return;
    }
    const unavailable = lines.find(function (line) { return line.quantity > line.product.stock || line.product.stock <= 0; });
    if (unavailable) {
      sanitizeCart();
      renderCart();
      updateCartIndicators();
      M.showToast('Một số bó hoa vừa thay đổi số lượng. Giỏ hoa đã được cập nhật.', 'info');
      return;
    }

    hideFormError();
    setDeliveryConstraints();
    updateMessageCounter();
    renderCheckoutSummary();
    els.cartDialog.close();
    M.openDialog(els.checkoutDialog);
  }

  function showSuccess(order) {
    if (els.successName) els.successName.textContent = order.customer_name;
    if (els.successCode) els.successCode.textContent = M.orderCode(order.id);
    if (els.successDate) els.successDate.textContent = M.formatDateVN(order.delivery_date);
    if (els.successTotal) els.successTotal.textContent = M.formatCurrency(order.total_amount);
    if (els.successRecipient) els.successRecipient.textContent = order.customer_name + ' · ' + M.formatPhoneForDisplay(order.phone);
  }

  async function submitOrder() {
    if (state.submitting) return;
    hideFormError();

    let firstInvalid = null;
    checkoutFields.forEach(function (field) {
      const valid = validateField(field, true);
      if (!valid && !firstInvalid) firstInvalid = document.getElementById(field.inputId);
    });
    if (firstInvalid) {
      firstInvalid.focus();
      return;
    }

    const lines = getCartLines();
    if (lines.length === 0) {
      showFormError('Giỏ hoa của bạn đang trống. Hãy chọn hoa trước khi đặt hàng.');
      return;
    }
    const unavailable = lines.find(function (line) { return line.quantity > line.product.stock || line.product.stock <= 0; });
    if (unavailable) {
      sanitizeCart();
      renderCart();
      updateCartIndicators();
      renderCheckoutSummary();
      showFormError('Số lượng của “' + unavailable.product.name + '” vừa thay đổi. Giỏ hoa đã được cập nhật, bạn vui lòng kiểm tra lại trước khi đặt.');
      return;
    }

    const getValue = function (id) { return document.getElementById(id).value; };
    const totals = cartTotals(lines);
    const orderPayload = {
      customer_name: getValue('customerName').trim().replace(/\s+/g, ' '),
      phone: getValue('customerPhone').trim().replace(/[\s.\-()]/g, ''),
      address: getValue('customerAddress').trim().replace(/\s+/g, ' '),
      delivery_date: getValue('deliveryDate'),
      card_message: getValue('cardMessage').trim(),
      total_amount: totals.amount,
      status: M.ORDER_STATUSES[0]
    };

    state.submitting = true;
    els.checkoutDialog.dataset.busy = 'true';
    M.setButtonLoading(els.checkoutSubmit, true, 'Đang ghi nhận đơn hoa…');

    let createdOrder = null;
    try {
      const orderRes = await M.supabase
        .from('orders')
        .insert(orderPayload)
        .select('id, created_at')
        .single();
      if (orderRes.error) throw orderRes.error;
      if (!orderRes.data || orderRes.data.id == null) throw new Error('Supabase không trả về mã đơn hàng.');
      createdOrder = orderRes.data;

      const itemsPayload = lines.map(function (line) {
        return {
          order_id: createdOrder.id,
          product_id: line.product.id,
          product_name: line.product.name,
          quantity: line.quantity,
          unit_price: line.product.price
        };
      });
      const itemsRes = await M.supabase.from('order_items').insert(itemsPayload);
      if (itemsRes.error) {
        // Hoàn tác đơn vừa tạo để không để lại đơn thiếu sản phẩm.
        try {
          await M.supabase.from('orders').delete().eq('id', createdOrder.id);
        } catch (cleanupError) {
          console.warn('Không thể hoàn tác đơn hàng:', cleanupError);
        }
        throw itemsRes.error;
      }

      const placed = Object.assign({}, orderPayload, {
        id: createdOrder.id,
        created_at: createdOrder.created_at || new Date().toISOString()
      });

      state.cart = [];
      saveCart();
      renderCart();
      updateCartIndicators();
      els.checkoutForm.reset();
      clearFieldErrors();
      hideFormError();
      updateMessageCounter();
      setDeliveryConstraints();
      showSuccess(placed);
      els.checkoutDialog.close();
      M.openDialog(els.successDialog);
      M.showToast('Đơn hoa ' + M.orderCode(placed.id) + ' đã được ghi nhận.', 'success');
    } catch (error) {
      console.error('Đặt hàng thất bại:', error);
      const message = M.errorMessage(error, 'Không thể lưu đơn hoa lúc này. Vui lòng thử lại hoặc gọi hotline để được hỗ trợ.');
      showFormError(message + ' Nếu lỗi vẫn tiếp diễn, bạn có thể gọi ' + M.shop.phone + '.');
    } finally {
      state.submitting = false;
      delete els.checkoutDialog.dataset.busy;
      M.setButtonLoading(els.checkoutSubmit, false);
      const linesAfter = getCartLines();
      setSubmitTotal(cartTotals(linesAfter).amount);
    }
  }

  /* ====================== Gắn sự kiện ====================== */

  function cacheElements() {
    els.header = document.getElementById('siteHeader');
    els.menuToggle = document.getElementById('menuToggle');
    els.mobileNav = document.getElementById('mobileNav');
    els.categoryChips = document.getElementById('categoryChips');
    els.searchInput = document.getElementById('searchInput');
    els.searchClear = document.getElementById('searchClear');
    els.sortSelect = document.getElementById('sortSelect');
    els.productCount = document.getElementById('productCount');
    els.resetFiltersBtn = document.getElementById('resetFiltersBtn');
    els.catalogStatus = document.getElementById('catalogStatus');
    els.productGrid = document.getElementById('productGrid');
    els.loadMoreBtn = document.getElementById('loadMoreBtn');
    els.productDialog = document.getElementById('productDialog');
    els.productDialogContent = document.getElementById('productDialogContent');
    els.cartDialog = document.getElementById('cartDialog');
    els.cartContent = document.getElementById('cartContent');
    els.cartTitleCount = document.getElementById('cartTitleCount');
    els.checkoutDialog = document.getElementById('checkoutDialog');
    els.checkoutForm = document.getElementById('checkoutForm');
    els.checkoutFormError = document.getElementById('checkoutFormError');
    els.checkoutSubmit = document.getElementById('checkoutSubmit');
    els.checkoutSummaryItems = document.getElementById('checkoutSummaryItems');
    els.successDialog = document.getElementById('successDialog');
    els.successName = document.getElementById('successName');
    els.successCode = document.getElementById('successCode');
    els.successDate = document.getElementById('successDate');
    els.successTotal = document.getElementById('successTotal');
    els.successRecipient = document.getElementById('successRecipient');
    els.mobileCartBar = document.getElementById('mobileCartBar');
    els.mobileCartTotal = document.getElementById('mobileCartTotal');
  }

  function toggleMobileMenu(force) {
    if (!els.mobileNav || !els.menuToggle) return;
    const open = typeof force === 'boolean' ? force : els.mobileNav.hidden;
    els.mobileNav.hidden = !open;
    els.menuToggle.setAttribute('aria-expanded', String(open));
    els.menuToggle.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
  }

  function initHeader() {
    const onScroll = function () {
      if (els.header) els.header.classList.toggle('is-scrolled', window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    if (!els.menuToggle || !els.mobileNav) return;
    els.menuToggle.addEventListener('click', function () { toggleMobileMenu(); });
    els.mobileNav.addEventListener('click', function (event) {
      if (event.target.closest('a')) toggleMobileMenu(false);
    });
    document.addEventListener('click', function (event) {
      if (!els.mobileNav.hidden && !event.target.closest('.site-header')) toggleMobileMenu(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !els.mobileNav.hidden) {
        toggleMobileMenu(false);
        els.menuToggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 980 && !els.mobileNav.hidden) toggleMobileMenu(false);
    });
  }

  function initReveal() {
    const items = document.querySelectorAll('.reveal');
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!('IntersectionObserver' in window) || reduceMotion) {
      items.forEach(function (item) { item.classList.add('is-visible'); });
      return;
    }
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    items.forEach(function (item) { observer.observe(item); });
  }

  function initDialogs() {
    [els.productDialog, els.cartDialog, els.checkoutDialog, els.successDialog].forEach(function (dialog) {
      M.bindDialogBasics(dialog);
    });
    if (els.productDialog) {
      els.productDialog.addEventListener('close', function () {
        state.activeProductId = null;
        state.modalQty = 1;
      });
    }
    if (els.checkoutDialog) {
      els.checkoutDialog.addEventListener('close', function () {
        if (!state.submitting) hideFormError();
      });
    }
  }

  function bindStaticEvents() {
    document.querySelectorAll('[data-open-cart]').forEach(function (button) {
      button.addEventListener('click', function () {
        renderCart();
        updateCartIndicators();
        M.openDialog(els.cartDialog);
      });
    });

    // Danh mục
    els.categoryChips.addEventListener('click', function (event) {
      const chip = event.target.closest('[data-category]');
      if (!chip || state.loading || state.loadError) return;
      state.filters.category = chip.dataset.category || 'all';
      state.visibleCount = PAGE_SIZE;
      renderCategoryChips();
      renderProducts();
    });

    // Tìm kiếm
    let searchTimer = null;
    els.searchInput.addEventListener('input', function () {
      els.searchClear.hidden = els.searchInput.value.length === 0;
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(function () {
        state.filters.search = els.searchInput.value;
        state.visibleCount = PAGE_SIZE;
        renderProducts();
      }, 160);
    });
    els.searchInput.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        window.clearTimeout(searchTimer);
        state.filters.search = els.searchInput.value;
        state.visibleCount = PAGE_SIZE;
        renderProducts();
      }
    });
    els.searchClear.addEventListener('click', function () {
      window.clearTimeout(searchTimer);
      els.searchInput.value = '';
      els.searchClear.hidden = true;
      state.filters.search = '';
      state.visibleCount = PAGE_SIZE;
      renderProducts();
      els.searchInput.focus();
    });

    // Sắp xếp
    els.sortSelect.addEventListener('change', function () {
      state.filters.sort = els.sortSelect.value;
      state.visibleCount = PAGE_SIZE;
      renderProducts();
    });

    els.resetFiltersBtn.addEventListener('click', resetFilters);

    // Xem thêm
    els.loadMoreBtn.addEventListener('click', function () {
      state.visibleCount += PAGE_SIZE;
      renderProducts();
    });

    // Trạng thái danh sách (thử lại / xóa lọc)
    els.catalogStatus.addEventListener('click', function (event) {
      if (event.target.closest('[data-retry-catalog]')) {
        loadCatalog();
      } else if (event.target.closest('[data-reset-filters]')) {
        resetFilters();
      }
    });

    // Lưới sản phẩm
    els.productGrid.addEventListener('click', function (event) {
      const addBtn = event.target.closest('[data-add-product]');
      if (addBtn) {
        addToCart(addBtn.dataset.addProduct, 1);
        return;
      }
      const openBtn = event.target.closest('[data-open-product]');
      if (openBtn) openProduct(openBtn.dataset.openProduct);
    });

    // Modal sản phẩm
    els.productDialogContent.addEventListener('click', function (event) {
      const stepBtn = event.target.closest('[data-modal-qty-step]');
      if (stepBtn) {
        const product = getProduct(state.activeProductId);
        if (!product) return;
        const step = M.toNumber(stepBtn.dataset.modalQtyStep, 0);
        state.modalQty = Math.min(Math.max(1, state.modalQty + step), Math.max(1, product.stock));
        updateModalQtyUi();
        return;
      }
      if (event.target.closest('[data-modal-add]')) {
        addToCart(state.activeProductId, state.modalQty);
      }
    });

    // Giỏ hàng
    els.cartContent.addEventListener('click', function (event) {
      const actionBtn = event.target.closest('[data-cart-action]');
      if (actionBtn) {
        const action = actionBtn.dataset.cartAction;
        const itemEl = actionBtn.closest('[data-cart-item]');
        const productId = itemEl ? itemEl.dataset.cartItem : null;

        if (action === 'browse') {
          els.cartDialog.close();
          const collection = document.getElementById('collection');
          if (collection) collection.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        if (action === 'checkout') {
          startCheckout();
          return;
        }
        if (action === 'retry') {
          loadCatalog();
          renderCart();
          return;
        }
        if (!productId) return;
        if (action === 'increase') changeCartQuantity(productId, 1);
        else if (action === 'decrease') changeCartQuantity(productId, -1);
        else if (action === 'remove') removeCartItem(productId);
        return;
      }

      const openBtn = event.target.closest('[data-open-product]');
      if (openBtn) {
        els.cartDialog.close();
        openProduct(openBtn.dataset.openProduct);
      }
    });

    // Form đặt hàng
    els.checkoutForm.addEventListener('submit', function (event) {
      event.preventDefault();
      submitOrder();
    });

    els.checkoutForm.addEventListener('input', function (event) {
      const target = event.target;
      if (target && target.id === 'cardMessage') updateMessageCounter();
      const field = checkoutFields.find(function (item) { return item.inputId === target.id; });
      if (field && target.closest('.field') && target.closest('.field').classList.contains('field--invalid')) {
        validateField(field, true);
      }
    });

    els.checkoutForm.addEventListener('focusout', function (event) {
      const target = event.target;
      const field = checkoutFields.find(function (item) { return item.inputId === target.id; });
      if (field) validateField(field, true);
    });

    els.checkoutForm.addEventListener('click', function (event) {
      const idea = event.target.closest('[data-message]');
      if (!idea) return;
      const messageInput = document.getElementById('cardMessage');
      messageInput.value = String(idea.dataset.message || '').slice(0, MAX_MESSAGE_LENGTH);
      messageInput.dispatchEvent(new Event('input', { bubbles: true }));
      validateField(checkoutFields[4], true);
      messageInput.focus();
    });

    // Đồng bộ giỏ hàng giữa các tab
    window.addEventListener('storage', function (event) {
      if (event.key !== CART_KEY) return;
      state.cart = loadCart();
      sanitizeCart();
      renderCart();
      updateCartIndicators();
    });
  }

  function init() {
    cacheElements();
    state.cart = loadCart();
    initHeader();
    initDialogs();
    bindStaticEvents();
    initReveal();
    setDeliveryConstraints();
    updateMessageCounter();
    renderCategoryChips();
    renderCart();
    updateCartIndicators();
    loadCatalog();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
