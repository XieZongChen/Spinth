/** 小地图快照（只读查询；不暴露 VM/Model 引用） */
export interface IMinimapItem {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}
