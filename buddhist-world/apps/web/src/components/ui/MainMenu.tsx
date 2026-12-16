import { motion } from "framer-motion";
import { useNet } from "../../stores/net";

interface MainMenuProps {
  displayName: string;
  onEnter: () => void;
  onOpenMap: () => void;
  onOpenPrayer: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function MainMenu({ displayName, onEnter, onOpenMap, onOpenPrayer, onOpenSettings, onLogout }: MainMenuProps) {
  const { status, remoteIds } = useNet();
  const statusLabel = status === "in-region" ? "ĐÃ VÀO THẾ GIỚI" : status === "reconnecting" ? "ĐANG KẾT NỐI LẠI" : status === "error" ? "MẤT KẾT NỐI" : status === "connecting" ? "ĐANG KẾT NỐI KHU VỰC" : "ĐANG CHUẨN BỊ";
  const statusTone = status === "in-region" ? "is-online" : status === "error" ? "is-error" : "is-pending";
  return (
    <motion.main className="bw-main-menu" data-ui aria-label="Màn hình giới thiệu Buddhist World"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .38 }}>
      <div className="bw-menu-atmosphere" aria-hidden="true">
        <span className="bw-menu-orbit bw-menu-orbit-one" />
        <span className="bw-menu-orbit bw-menu-orbit-two" />
        <span className="bw-menu-grain" />
      </div>
      <header className="bw-menu-header">
        <a className="bw-menu-brand" href="#world-menu" aria-label="Buddhist World">
          <span className="bw-menu-seal" aria-hidden="true"><img src="/brand/buddhist-world-mark.svg" alt="" /></span>
          <span><small>A LIVING WORLD OF STILLNESS</small><strong>BUDDHIST WORLD</strong></span>
        </a>
        <div className="bw-menu-account">
          <span className={`bw-menu-presence ${statusTone}`}><i className={`is-${status}`} /> {statusLabel} <span className="bw-menu-presence-count">· {remoteIds.length} KHÁCH ĐANG THAM QUAN</span></span>
          <span className="bw-menu-player" title={displayName}>{displayName}</span>
          <button type="button" className="bw-menu-logout" onClick={onLogout}>Đăng xuất <span aria-hidden="true">↗</span></button>
        </div>
      </header>

      <section className="bw-menu-content" id="world-menu">
        <div className="bw-menu-intro">
          <p className="bw-menu-eyebrow"><span /> CHÀO MỪNG TRỞ LẠI <span className="bw-menu-eyebrow-end">· HÀNH TRÌNH CỦA BẠN</span></p>
          <h1>Chạm ngõ<br /><em>miền an nhiên.</em></h1>
          <p>Rời nhịp sống thường nhật, bước qua cổng chùa Việt, tự do khám phá núi rừng, hồ sen và những không gian tĩnh tâm.</p>
          <button type="button" className="bw-menu-primary" onClick={onEnter}>
            <span><small>THẾ GIỚI ĐANG CHỜ BẠN</small><strong>VÀO KHÔNG GIAN 3D</strong></span>
            <b aria-hidden="true">↗</b>
          </button>
          <div className="bw-menu-principles" aria-label="Tinh thần thế giới">
            <span><i aria-hidden="true">✧</i> KHÁM PHÁ TỰ DO</span>
            <span><i aria-hidden="true">◌</i> TÔN NGHIÊM</span>
            <span><i aria-hidden="true">☸</i> CHÍNH NIỆM</span>
          </div>
        </div>

        <nav className="bw-menu-destinations" aria-label="Điểm đến">
          <button type="button" className="bw-menu-destination" onClick={onOpenMap}>
            <span className="bw-destination-index">01 / KHÁM PHÁ</span>
            <span className="bw-destination-symbol" aria-hidden="true">⌖</span>
            <strong>Bản đồ khuôn viên</strong>
            <small>Xem các điểm mốc trong khu vực chùa</small>
            <span className="bw-destination-arrow" aria-hidden="true">↗</span>
          </button>
          <button type="button" className="bw-menu-destination" aria-label="Mở niệm Phật" onClick={onOpenPrayer}>
            <span className="bw-destination-index">02 / TĨNH TÂM</span>
            <span className="bw-destination-symbol" aria-hidden="true">☸</span>
            <strong>Niệm Phật</strong>
            <small>Dành một khoảng lặng để chuyên tâm theo từng câu niệm</small>
            <span className="bw-destination-arrow" aria-hidden="true">↗</span>
          </button>
          <button type="button" className="bw-menu-destination" aria-label="Mở cài đặt trải nghiệm" onClick={onOpenSettings}>
            <span className="bw-destination-index">03 / TRẢI NGHIỆM</span>
            <span className="bw-destination-symbol" aria-hidden="true">⚙</span>
            <strong>Cài đặt trải nghiệm</strong>
            <small>Âm thanh, đồ họa, camera và điều khiển</small>
            <span className="bw-destination-arrow" aria-hidden="true">↗</span>
          </button>
        </nav>
      </section>

      <footer className="bw-menu-footer">
        <span>VIỆT NAM <i /> KHÔNG GIAN VĂN HÓA & TĨNH TÂM</span>
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / TOUCH TO EXPLORE</span>
      </footer>
    </motion.main>
  );
}
