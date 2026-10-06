import type { AdminUiLocale } from '../../preferences/preferences'

export const recordingLabels = {
  'zh-Hant': {
    delete: '刪除',
    title: '影音專區', create: '新增錄影', noRecords: '尚無錄影。',
    uploadedAt: '處理完成時間', name: '標題', status: '發布狀態', expires: '下架時間', actions: '操作', open: '開啟',
    loadError: '暫時無法載入錄影資料。', saveError: '操作未完成，請確認狀態後重試。', uploadError: '上傳未完成，可重新選擇原檔重試。',
    files: '影片檔案', publish: '發布', unpublish: '下架', featured: '置頂', hidden: '隱藏', draft: '草稿', published: '已發布', reload: '重新載入', back: '返回清單', cancel: '取消',
  },
  'zh-Hans': {
    delete: '删除',
    title: '影音专区', create: '新增录像', noRecords: '暂无录像。',
    uploadedAt: '处理完成时间', name: '标题', status: '发布状态', expires: '下架时间', actions: '操作', open: '打开',
    loadError: '暂时无法加载录像资料。', saveError: '操作未完成，请确认状态后重试。', uploadError: '上传未完成，可重新选择原文件重试。',
    files: '视频文件', publish: '发布', unpublish: '下架', featured: '置顶', hidden: '隐藏', draft: '草稿', published: '已发布', reload: '重新加载', back: '返回列表', cancel: '取消',
  },
  en: {
    delete: 'Delete',
    title: 'Member videos', create: 'Add recording', noRecords: 'No recordings yet.',
    uploadedAt: 'Processing completed', name: 'Title', status: 'Publication', expires: 'Available until', actions: 'Action', open: 'Open',
    loadError: 'Recordings are temporarily unavailable.', saveError: 'The action did not finish. Check the status before retrying.', uploadError: 'Upload did not finish. Select the original file to retry.',
    files: 'Video file', publish: 'Publish', unpublish: 'Unpublish', featured: 'Featured', hidden: 'Hidden', draft: 'Draft', published: 'Published', reload: 'Reload', back: 'Back to list', cancel: 'Cancel',
  },
} satisfies Record<AdminUiLocale, Record<string, string>>
