/**
 * Cấu hình kết nối Supabase và thông tin cửa hàng.
 * Chỉ dùng khóa công khai (publishable / anon key) trong file này.
 * Không đặt secret key hoặc service_role key trong mã nguồn phía trình duyệt.
 */
window.APP_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://moewfjibbnfkhjvzlvir.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_z8kBc8kNarxsnM4s9LRGJA_MiFOWmiS',

  SHOP: Object.freeze({
    name: 'Mây Hoa',
    tagline: 'Tiệm hoa của những điều dịu dàng',
    phone: '0909 123 456',
    email: 'hello@mayhoa.vn',
    address: 'Số 18 phố Hoa Sữa, Tây Hồ, Hà Nội',
    hours: '08:00 – 21:00 mỗi ngày',
    currency: '₫'
  })
});
