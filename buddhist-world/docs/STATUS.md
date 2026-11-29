# Buddhist World — trạng thái hiện tại

Cập nhật: 2026-11-29.

**Nguồn trạng thái chuẩn:** [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). Tài liệu này tóm tắt các thay đổi gần nhất; không thay thế bằng chứng CI/runtime.

## Các phần đã triển khai

- Profile UI trong HUD: tải hồ sơ, sửa tên hiển thị, lưu qua API và đồng bộ Zustand.
- Auth/session: register/login, refresh rotation/reuse detection, logout/session revocation.
- Checkpoint và vị trí: lưu region, checkpoint, tọa độ và yaw; autosave mỗi 15 giây, khi disconnect và trước khi đổi region.
- Integration tests PostgreSQL + Redis: auth, session, profile, checkpoint, Redis revocation, reconnect, duplicate socket và remote animation.
- Multiplayer: single-active-socket, remote animation snapshot, reconnect và spatial-hash interest lookup.
- Region loading: manifest tám GLB nhân vật/kiến trúc và bốn GLB đạo cụ tương tác review, transform/collider proxy, chunk proximity và fallback blockout; model chỉ mount khi region/chunk tương ứng active.
- Blender pipeline: có asset/texture/animation validation và batch export scripts.
- GLB validation: kiểm tra model môi trường và nhân vật; CI có bước chạy validator.
- Performance diagnostics: quality profiles, adaptive step-down và DEV overlay đo FPS/frame time/draw calls/triangles/geometry/texture counters.

## Bằng chứng kiểm thử

- GitHub Actions run #202 đã pass: install, TypeScript typecheck, unit tests, PostgreSQL + Redis integration tests và production builds.
- Run #204 cũng pass trên commit tài liệu tiếp theo.
- GitHub Actions run #222 đã pass: typecheck, unit tests, PostgreSQL/Redis integration tests, GLB validator và production builds.
- Hai lần chạy mới nhất trên remote head `4e6888e` (Actions run `46218799321` cho pull request và `46218794748` cho push) có `full-stack-e2e` pass nhưng `validate` fail ở visitor test: mô tả Lầu trống dưới 80 ký tự. Local commit `385c1ba` đã bổ sung hướng dẫn; cần push và đợi CI xác minh lại.

## Chưa nghiệm thu / giới hạn

- Tám GLB nhân vật/kiến trúc ở `TECHNICALLY_VALIDATED`; bốn GLB chuông, tượng Phật, lư hương và bàn thờ ở `PROCEDURAL_BASE`. Cả hai nhóm vẫn cần cultural/art review và target-device acceptance.
- Blender 5.2.3 đã tạo các file nguồn và GLB review; vẫn cần runtime animation/material review trong game.
- Chưa benchmark trên desktop/mobile thật; overlay chỉ cung cấp số liệu khi chạy game.
- Region loader có proximity chunks cho kiến trúc; navmesh tham chiếu trong manifest vẫn chưa được author/accept nên map chưa dẫn đường tránh vật cản.
- Multiplayer vẫn là một server instance; chưa có Redis Socket.IO adapter, multi-instance scaling hoặc load test.
- Persistent world hiện lưu người chơi; chưa có hệ thống shared object/quest/inventory state hoàn chỉnh.
- Không chạy migration trên database người dùng/production, không deploy, không merge và không sửa `main` nếu chưa có xác nhận.

## Kiểm thử local

Dùng database có tên chứa `test` riêng và Redis DB `15`; không trỏ integration suite vào database đang sử dụng:

```bat
set BW_TEST_DATABASE_URL=postgres://bw:bw_dev_password@localhost:5432/buddhist_world_test
set BW_TEST_REDIS_URL=redis://localhost:6379/15
pnpm --filter @bw/server test:integration
```

Kiểm tra GLB sau khi có asset:

```bat
pnpm validate:glb -- apps/web/public/assets
pnpm validate:glb -- apps/web/public/assets/characters --character
```

Nếu chưa có GLB, validator sẽ báo không tìm thấy file và trả mã lỗi; chỉ dùng `--allow-empty` trong CI để xác nhận công cụ hoạt động trước khi asset được đưa vào repository.


## Hero Buddha Statue — cập nhật authoring

- **Đã thêm:** blender/scripts/retopologize_buddha_sculpt.py tạo auto-quad review mesh từ sculpt đã hoàn thiện trên bản sao, giữ nguyên file sculpt nguồn.
- **Đã thêm:** blender/scripts/generate_buddha_sculpt_workspace.py tạo workspace mới cho tượng generic ngồi thiền; giữ source riêng, tạo Multires sculpt copy, auto-quad starter bằng Quadriflow khi Blender hỗ trợ, và plinth blockout không nằm trong EXPORT.
- **Đã thêm:** docs/HERO_BUDDHA_SCULPT_RETOPOLOGY.md mô tả sculpt → manual cleanup retopology → UV → bake → PBR → LOD → runtime QA.
- **Đã cập nhật:** docs/BLENDER_PIPELINE.md để liên kết quy trình này.
- **Kiểm tra tự động:** GitHub Actions workflow Blender Script Syntax, run #6, đã PASS bước compileall cho các Blender Python scripts; đây chỉ là kiểm tra cú pháp, không phải Blender runtime test.
- **Chưa thực hiện / chưa nghiệm thu:** chưa chạy script bằng Blender, chưa có file .blend được sinh, chưa có high-poly sculpt do artist chỉnh, chưa có retopology đã sửa edge flow, UV, bake maps, LOD hoặc GLB. Quadriflow nếu chạy thành công chỉ là auto-quad starter, không phải topology production.
- **Không thay đổi:** region manifest, runtime assets, database, production deployment và nhánh main.

Trạng thái Hero Buddha hiện tại: **AUTHORING TOOLING ADDED / BLENDER EXECUTION PENDING / ASSET NOT ACCEPTED**.
