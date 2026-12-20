import {
  ProjectFileError,
  type ProjectFileErrorCode,
  type IProjectWarning,
} from '@spinth/core/host';

/** §10 错误码 → 用户提示（PROJECT_ABORTED 静默不展示） */
export const ERROR_MESSAGES: Record<ProjectFileErrorCode, string> = {
  PROJECT_NOT_READY: '画布尚未就绪，请稍后重试',
  PROJECT_ABORTED: '',
  PROJECT_CRYPTO_UNAVAILABLE: '浏览器不支持安全校验，无法导出/导入',
  PROJECT_ARCHIVE_INVALID: '项目文件已损坏或不是 spinth 项目，请重选文件',
  PROJECT_ARCHIVE_LIMIT: '项目文件超过大小限制',
  PROJECT_MANIFEST_INVALID: '项目文件清单无效，请重选文件',
  PROJECT_VERSION_UNSUPPORTED: '项目文件版本过新，请升级 spinth',
  PROJECT_DOCUMENT_INVALID: '项目文档数据损坏，无法导入',
  PROJECT_DOCUMENT_LIMIT: '项目文档超过大小限制',
  PROJECT_ASSET_MISSING: '项目缺少图片资产，导入已取消',
  PROJECT_ASSET_INVALID: '项目图片校验失败，导入已取消',
  PROJECT_ASSET_LIMIT: '项目图片超过大小限制',
  PROJECT_DOC_ID_COLLISION: '无法创建新画布，请重试',
  PROJECT_STORAGE_WRITE_FAILED: '本地存储空间不足或不可用，导入未完成',
};

/** 导出侧的资产缺失/损坏专用文案（§10：与导入侧区分） */
export const EXPORT_ASSET_ERROR = '有图片资产缺失或损坏，无法完整导出；请删除坏图后重试';

/** §5.1 warning → 用户文案（导出/导入共用，外链/dataURL 是 D3 的用户可见面） */
export function warningText(w: IProjectWarning): string {
  const n = w.count ?? 1;
  switch (w.code) {
    case 'EXTERNAL_IMAGES_SKIPPED':
      return `有 ${n} 张外链图片未打包进项目文件（仅保留原链接，导入后需联网加载）`;
    case 'DATA_URL_IMAGES_INCLUDED':
      return `有 ${n} 张内嵌（data URL）图片保留在文档内，未单独打包`;
    case 'EMPTY_PROJECT':
      return '空画布：项目文件不含任何控件';
    case 'UNKNOWN_ARCHIVE_ENTRIES_IGNORED':
      return `项目文件含 ${n} 个未知条目，已忽略`;
    case 'UNREFERENCED_ASSETS_IGNORED':
      return `${n} 个未被文档引用的资产未写入本地资产库`;
    case 'CURRENT_DOC_FLUSH_FAILED':
      return '当前画布保存未完成，请确认保存后再关闭页面';
  }
}

export function messageOf(err: unknown, phase: 'export' | 'import'): string | null {
  if (!(err instanceof ProjectFileError)) {
    console.error('[spinth:project] 未预期错误', err);
    return '操作失败，请重试';
  }
  console.error('[spinth:project] 项目文件操作失败', err.code, err.details ?? '');
  if (err.code === 'PROJECT_ABORTED') return null; // 静默
  if (
    phase === 'export' &&
    (err.code === 'PROJECT_ASSET_MISSING' || err.code === 'PROJECT_ASSET_INVALID')
  ) {
    return EXPORT_ASSET_ERROR;
  }
  return ERROR_MESSAGES[err.code];
}

/** Blob URL + <a download> 触发浏览器下载（§6：不弹另存为对话框） */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // 等下载真正启动后回收
}
