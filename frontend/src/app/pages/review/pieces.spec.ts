import { Span } from '../../core/models';
import { buildPieces, hasAlnum, spanKey, toEdits, trimRange } from './pieces';

const span = (start: number, end: number, tag = '<PERSON_1>', entity = 'PERSON'): Span =>
  ({ seg: 's1', start, end, entity, tag, score: 0.9, recognizer: 'x' });

describe('buildPieces', () => {
  const text = 'Ông Nguyễn Văn An, SĐT 0912345678.';

  it('chia text thành mảnh, ghép lại đúng text gốc', () => {
    const pieces = buildPieces(text, [span(4, 17)], [span(23, 33, '', 'VN_PHONE')], [], () => false);
    expect(pieces.map((p) => p.text).join('')).toBe(text);
    expect(pieces.map((p) => p.kind)).toEqual(['text', 'masked', 'text', 'kept', 'text']);
    expect(pieces[1].text).toBe('Nguyễn Văn An');
  });

  it('chỗ đang che thắng chỗ thêm mới / phát hiện bị giữ khi chồng nhau', () => {
    const pieces = buildPieces(text, [span(4, 17)],
      [span(11, 17, '', 'X')], [{ seg: 's1', start: 4, end: 10, entity: 'PERSON', all: false }], () => false);
    expect(pieces.filter((p) => p.kind !== 'text').map((p) => p.kind)).toEqual(['masked']);
  });

  it('đánh dấu chỗ che đang chờ bỏ', () => {
    const s = span(4, 17);
    const pieces = buildPieces(text, [s], [], [], (x) => spanKey(x) === spanKey(s));
    expect(pieces[1].removed).toBe(true);
  });

  it('bỏ qua span lệch ra ngoài text', () => {
    const pieces = buildPieces('abc', [span(2, 10)], [], [], () => false);
    expect(pieces).toEqual([{ start: 0, end: 3, text: 'abc', kind: 'text' }]);
  });
});

describe('trimRange / hasAlnum', () => {
  it('cắt khoảng trắng, chấp nhận chọn ngược chiều', () => {
    expect(trimRange('  Lan  ', 7, 0)).toEqual({ start: 2, end: 5 });
    expect(trimRange('a   b', 1, 4)).toBeNull();
  });

  it('cần có chữ hoặc số (kể cả tiếng Việt)', () => {
    expect(hasAlnum(' , - ')).toBe(false);
    expect(hasAlnum('Đà')).toBe(true);
  });
});

describe('toEdits', () => {
  it('chỉ gửi các trường API nhận', () => {
    const e = toEdits([{ seg: 's', start: 0, end: 1, all: true }],
      [{ seg: 's', start: 2, end: 3, all: false, entity: 'PERSON' }]);
    expect(e).toEqual({
      remove: [{ seg: 's', start: 0, end: 1, all: true }],
      add: [{ seg: 's', start: 2, end: 3, all: false, entity: 'PERSON' }],
    });
  });
});
