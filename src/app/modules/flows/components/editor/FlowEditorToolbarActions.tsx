import { Bug, Pencil, Redo2, Rocket, Save, Settings2, Undo2 } from 'lucide-react';
import { Button } from '@/app/shared/components/ui/button';
import { Separator } from '@/app/shared/components/ui/separator';

export interface FlowEditorToolbarActionsProps {
  isEditing: boolean;
  pendingTrigger: boolean;
  activatingEdit: boolean;
  saving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenSettings: () => void;
  onOpenDebug: () => void;
  onSave: () => void;
  onPublish: () => void;
  onStartEdit: () => void;
}

export function FlowEditorToolbarActions({
  isEditing,
  pendingTrigger,
  activatingEdit,
  saving,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenSettings,
  onOpenDebug,
  onSave,
  onPublish,
  onStartEdit,
}: FlowEditorToolbarActionsProps) {
  if (!isEditing) {
    return (
      <>
        {!pendingTrigger && (
          <Button type="button" variant="outline" size="sm" onClick={onOpenDebug}>
            <Bug className="h-3.5 w-3.5" />
            调试
          </Button>
        )}
        <Button type="button" size="sm" disabled={activatingEdit} onClick={onStartEdit}>
          <Pencil className="h-3.5 w-3.5" />
          {activatingEdit ? '准备中...' : '编辑'}
        </Button>
      </>
    );
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onUndo}
        disabled={!canUndo}
        title="撤销 (Cmd/Ctrl+Z)"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onRedo}
        disabled={!canRedo}
        title="重做 (Cmd/Ctrl+Shift+Z)"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </Button>
      <Separator orientation="vertical" className="mx-0.5 h-4" />
      <Button type="button" variant="outline" size="sm" onClick={onOpenSettings}>
        <Settings2 className="h-3.5 w-3.5" />
        运行设置
      </Button>
      {!pendingTrigger && (
        <Button type="button" variant="outline" size="sm" onClick={onOpenDebug}>
          <Bug className="h-3.5 w-3.5" />
          调试
        </Button>
      )}
      <Button type="button" variant="outline" size="sm" onClick={onSave} disabled={saving}>
        <Save className="h-3.5 w-3.5" />
        {saving ? '保存中' : '保存'}
      </Button>
      <Button type="button" size="sm" onClick={onPublish}>
        <Rocket className="h-3.5 w-3.5" />
        发布
      </Button>
    </>
  );
}
