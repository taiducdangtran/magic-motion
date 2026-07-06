# Feature Specification: i2v Reference Core

**Feature Branch**: `001-i2v-reference-core`

**Created**: 2026-07-06

**Status**: Draft

**Input**: User description: "i2v Reference Core — nền chung image-to-video từ ảnh (thật hoặc canonical) để giải 4 bài toán North-Star 1-2-3-4 của Magic Motion bằng MỘT cơ chế thống nhất."

> Truy vết North-Star (constitution v1.1.0): bài toán **1** (đồng nhất bối cảnh), **2** (đồng nhất
> nhân vật/MC), **3** (đồng nhất SẢN PHẨM — guardrail cứng), **4** (góc máy điện ảnh).
>
> **Phạm vi 4/6 bài toán North-Star (CHỦ Ý — không phải thiếu sót):** feature này gom **bài 1-2-3-4**
> vì cả 4 chia CHUNG một cơ chế — *image-to-video từ ảnh (thật / canonical)*. Hai bài còn lại KHÔNG
> dùng cơ chế i2v nên thuộc phạm vi KHÁC:
> - **Bài 5 (ghép đa nhánh → 1 video): ĐÃ GIẢI XONG** (Phase 3 concat + Phase 4 Remotion + Phase 5
>   audio mix, verified live) — không cần spec mới.
> - **Bài 6 (hiệu ứng / motion graphics):** nền đã có (Phase 4 transition/text); sẽ là **feature
>   riêng** sau (mở rộng motion graphics + brand-kit P4b) — cơ chế dựng/render, KHÔNG phải i2v.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sản phẩm trong video đúng THẬT, không bị bịa (Priority: P1)

Người dựng video của 3 thương hiệu cung cấp **ảnh sản phẩm thật** (máy lọc nước…). Hệ thống sinh
video mà sản phẩm **giữ đúng nguyên bản** — đúng kiểu dáng, nút/van, logo, chất liệu — trong khi
camera và bối cảnh chuyển động quanh sản phẩm. Sản phẩm **không** bị thêm chi tiết lạ, không bị
"sáng tạo" sửa khác đi.

**Why this priority**: Đây là **guardrail cứng** của doanh nghiệp (không được quảng cáo sai sản
phẩm) và là **rủi ro kỹ thuật cao nhất** (AI gen video có xu hướng bịa chi tiết). Nếu không giải
được điều này, mọi tính năng khác vô nghĩa cho use-case 3 brand.

**Independent Test**: Cấp 1 ảnh sản phẩm thật + yêu cầu 1 cảnh video → đối chiếu từng khung hình với
ảnh gốc: sản phẩm phải khớp, không có chi tiết/material bịa ra.

**Acceptance Scenarios**:

1. **Given** người dựng có ảnh sản phẩm thật, **When** yêu cầu tạo cảnh với sản phẩm đó, **Then** sản
   phẩm trong video khớp ảnh gốc (không thêm/bớt/sửa chi tiết nhận thấy được).
2. **Given** một sản phẩm dùng cho nhiều cảnh, **When** tạo cả video, **Then** sản phẩm giữ nhất
   quán và đúng bản gốc qua mọi cảnh.
3. **Given** model không giữ được sản phẩm đúng, **When** hệ thống phát hiện, **Then** báo rõ (không
   im lặng xuất ra video sai sản phẩm).

---

### User Story 2 - Nhân vật/MC và bối cảnh nhất quán qua nhiều cảnh (Priority: P2)

Người dựng muốn **cùng một người dẫn (MC)** và **cùng một bối cảnh** xuất hiện nhất quán xuyên suốt
nhiều cảnh của một video, thay vì mỗi cảnh ra một người/không gian khác.

**Why this priority**: Nhất quán nhân vật/bối cảnh là chất lượng nền của video kể chuyện; quan trọng
nhưng ít rủi ro pháp lý hơn sản phẩm, nên đứng sau P1.

**Independent Test**: Tạo video ≥3 cảnh với cùng 1 nhân vật + 1 bối cảnh (từ ảnh thật hoặc ảnh
canonical do hệ thống sinh) → xác nhận người/không gian nhận diện được là "cùng một" qua các cảnh.

**Acceptance Scenarios**:

1. **Given** một ảnh nhân vật (thật hoặc canonical), **When** tạo nhiều cảnh, **Then** nhân vật nhận
   diện nhất quán qua các cảnh.
2. **Given** chưa có ảnh thật cho nhân vật/bối cảnh, **When** người dựng yêu cầu, **Then** hệ thống
   sinh **một** ảnh canonical rồi tái dùng nhất quán (không sinh lại khác nhau mỗi cảnh).

---

### User Story 3 - Chỉ định góc máy điện ảnh bằng đường vẽ (Priority: P3)

Thay vì mô tả chuyển động camera bằng đoạn văn dài, người dựng **vẽ đường đi của camera** (đường +
hướng + vòng lặp/orbit) lên ảnh tham chiếu. Hệ thống sinh video mà camera bay theo đúng đường đó,
**không để lại dấu vết đường vẽ** trong video cuối.

**Why this priority**: Nâng chất lượng điện ảnh và tốc độ làm việc; là "nice-to-have" mạnh nhưng
đứng sau việc đảm bảo sản phẩm/nhân vật đúng.

**Independent Test**: Cấp 1 ảnh + 1 đường vẽ (gồm 1 đoạn orbit) → tạo cảnh → xác nhận camera đi theo
đường và không còn vệt đường vẽ.

**Acceptance Scenarios**:

1. **Given** một ảnh + đường vẽ camera, **When** tạo cảnh, **Then** camera di chuyển theo đường đã
   chỉ định.
2. **Given** đường vẽ có đoạn orbit quanh chủ thể, **When** tạo cảnh, **Then** camera thực hiện được
   chuyển động vòng quanh chủ thể đó.
3. **Given** video đã sinh, **When** xem lại, **Then** không còn nhìn thấy đường vẽ/mũi tên chỉ dẫn.

---

### Edge Cases

- Ảnh tham chiếu chất lượng thấp / góc chụp bất lợi → chất lượng giữ-sản-phẩm giảm tới đâu?
- Model official không giữ được sản phẩm đúng (fidelity fail) → hệ thống phải phát hiện & báo, không
  xuất kết quả sai.
- Đường vẽ quá phức tạp (nhiều đoạn, orbit gắt) vượt khả năng model → báo rõ / hạ về chuyển động đơn
  giản, không im lặng.
- Kết hợp cùng lúc: sản phẩm thật + nhân vật + đường camera trong một cảnh → thứ tự ưu tiên khi xung
  đột (ưu tiên giữ sản phẩm đúng).
- Cảnh không cần ảnh tham chiếu (text-only) → luồng cũ vẫn chạy y nguyên (không hồi quy).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Hệ thống MUST cho phép người dựng cung cấp **ảnh thật** của nhân vật / sản phẩm / bối
  cảnh làm tham chiếu cho việc sinh cảnh.
- **FR-002**: Với sản phẩm, hệ thống MUST giữ sản phẩm **đúng như ảnh thật** — không thêm, bớt, hay
  sửa chi tiết / chất liệu / logo / kiểu dáng có thể nhận thấy.
- **FR-003**: Hệ thống MUST giữ **cùng một chủ thể** (nhân vật / sản phẩm / bối cảnh) nhất quán qua
  nhiều cảnh trong một video.
- **FR-004**: Người dựng MUST chỉ định được đường đi / góc máy camera bằng cách cung cấp **đường vẽ**
  (đường + hướng + orbit) gắn với một ảnh tham chiếu.
- **FR-005**: Hệ thống MUST sinh video có camera di chuyển theo đường đã chỉ định, và **không để lại
  dấu vết đường vẽ** trong video cuối.
- **FR-006**: Khi chưa có ảnh thật, hệ thống MUST sinh **một** ảnh chuẩn (canonical) một lần rồi tái
  dùng nhất quán cho các cảnh sau.
- **FR-007**: Trước khi sản xuất đầy đủ, hệ thống MUST cho phép **kiểm chứng từng chế độ bằng một cảnh
  thử** (verify-first), để xác nhận kết quả trước khi đầu tư chi phí lớn.
- **FR-008**: Khi model không đáp ứng yêu cầu (không giữ được sản phẩm, không theo được đường vẽ), hệ
  thống MUST **báo rõ ràng**, không im lặng xuất ra kết quả sai.
- **FR-009**: Hệ thống MUST **kiểm soát chi phí sinh** — đầu vào không đổi thì không phát sinh lần
  sinh (và chi phí) mới.
- **FR-010**: Các cảnh **không dùng** ảnh tham chiếu MUST chạy y như trước (không hồi quy chất lượng /
  chi phí / kết quả).

### Key Entities *(include if feature involves data)*

- **Reference (Tham chiếu)**: đại diện một chủ thể cần giữ nhất quán. Thuộc tính: loại (nhân vật /
  sản phẩm / bối cảnh), nguồn ảnh (thật do người dựng cấp HOẶC canonical do hệ thống sinh), vai trò
  sử dụng (giữ chủ thể / khoá khung đầu).
- **Camera Path (Đường máy)**: đại diện chuyển động camera mong muốn. Thuộc tính: chuỗi điểm/đường,
  hướng, kiểu chuyển động (thẳng / orbit), tốc độ (chậm / vừa / nhanh), phong cách; gắn với một
  Reference (ảnh nền để vẽ đường lên).
- **Scene (Cảnh)**: một đơn vị video. Dùng một hoặc nhiều Reference + tuỳ chọn Camera Path → sinh ra
  một clip giữ đúng chủ thể và đúng chuyển động camera.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Với ảnh sản phẩm thật, trong review nội bộ, **0 lỗi bịa** chi tiết/chất liệu sản phẩm
  (100% cảnh xuất ra có sản phẩm khớp ảnh gốc ở mức người xem không phân biệt được sai khác).
- **SC-002**: Cùng một sản phẩm / nhân vật được người xem nhận diện là "cùng một" qua **≥ 3 cảnh**
  liên tiếp trong một video.
- **SC-003**: Camera đi **đúng theo đường đã vẽ** ở phần lớn ca thử (mục tiêu ≥ 80% cảnh thử đạt), và
  **0 cảnh** còn sót vệt đường vẽ trong video cuối.
- **SC-004**: Mỗi chế độ (giữ sản phẩm / nhất quán chủ thể / đường camera) được **kiểm chứng bằng 1
  cảnh thử** trước khi mở sản xuất đầy đủ.
- **SC-005**: Khi lặp lại yêu cầu với **đầu vào không đổi**, hệ thống **không phát sinh chi phí sinh
  mới** (tái dùng kết quả đã có).

## Assumptions

- **Người dùng** = đội sản xuất video nội bộ của 3 thương hiệu (Thế Giới Lọc Tổng / Fuji Smart / Thế
  Giới Điện Giải); chưa phải người dùng thị trường mở (theo định vị 2 nấc — v1 nội bộ).
- **Hướng chủ đạo cho product fidelity** = khoá khung hình đầu = ảnh sản phẩm thật (frame đầu chính
  là ảnh gốc, camera/nền chuyển động quanh nó). Đây là **giả định cần verify live**; nếu chế độ này
  không đạt, mở sang phương án khác (ghép sản phẩm thật / kiểm soát chặt hơn).
- **v1 nhận đường vẽ dạng dữ liệu** (toạ độ / polyline + hướng + orbit); **UI/canvas để vẽ** nằm
  NGOÀI phạm vi v1.
- Ưu tiên **API cloud chính hãng**; phương án tự vận hành hạ tầng (self-host) chỉ mở khi API chính
  hãng không đạt (theo constitution — Nguyên tắc VII).
- Kế thừa nền tham chiếu-ảnh đã có (Phase 6): mở rộng thêm 2 chế độ mới (khoá khung đầu, đường camera).
- Ngoài phạm vi: đồng bộ giọng cấp-từ (word-level), tự vận hành GPU, và giao diện vẽ trực quan.
