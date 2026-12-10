import { useEffect, useState } from 'react';
import { Code2, Maximize2, Minimize2 } from 'lucide-react';
import { ScriptWorkspaceEditor } from '@/app/shared/components/editor/ScriptWorkspaceEditor';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { cn } from '@/app/shared/lib/utils';
import type {
  JsPackageDto,
  ScriptImportRef,
  ScriptModuleDto,
  VariableTreeNode,
} from '@/app/shared/types/apicenter';

interface ExpressionEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  initialExpression: string;
  initialImports: ScriptImportRef[];
  variables: VariableTreeNode[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  onConfirm: (expression: string, imports: ScriptImportRef[]) => void;
}

export function ExpressionEditorDialog({
  open,
  onOpenChange,
  title,
  initialExpression,
  initialImports,
  variables,
  scriptModules,
  jsPackages,
  onConfirm,
}: ExpressionEditorDialogProps) {
  const [draftExpr, setDraftExpr] = useState(initialExpression);
  const [draftImports, setDraftImports] = useState<ScriptImportRef[]>(initialImports);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraftExpr(initialExpression);
    setDraftImports(initialImports);
    setIsFullscreen(false);
  }, [open, initialExpression, initialImports]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          isFullscreen
            ? 'top-0 left-0 h-screen max-h-screen w-screen max-w-none translate-x-0 translate-y-0 rounded-none border-0 sm:max-w-none'
            : 'h-[78vh] sm:max-w-4xl',
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setIsFullscreen((prev) => !prev)}
          className="absolute top-2.5 right-11 text-muted-foreground hover:text-foreground"
          title={isFullscreen ? '退出全屏' : '全屏显示'}
          aria-label={isFullscreen ? '退出全屏' : '全屏显示'}
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
        </Button>

        <DialogHeader className="pr-20">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-primary" />
            <DialogTitle>{title ? `编辑表达式 · ${title}` : '编辑表达式'}</DialogTitle>
          </div>
        </DialogHeader>

        <ScriptWorkspaceEditor
          value={draftExpr}
          onChange={setDraftExpr}
          placeholder="编写 JavaScript 表达式，点击右侧变量或脚本即可在光标处插入"
          variables={variables}
          imports={draftImports}
          onImportsChange={setDraftImports}
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          scriptInsertFormat="identifier"
        />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            type="button"
            onClick={() => {
              onConfirm(draftExpr, draftImports);
              onOpenChange(false);
            }}
          >
            确认
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
