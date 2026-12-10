import { useState } from 'react';
import { Settings } from 'lucide-react';
import { ScriptDependencyDialog } from '@/app/shared/components/editor/ScriptDependencySelector';
import { Button } from '@/app/shared/components/ui/button';
import type { JsPackageDto, ScriptImportRef, ScriptModuleDto } from '@/app/shared/types/apicenter';

interface ScriptImportsGearProps {
  imports: ScriptImportRef[];
  scriptModules: ScriptModuleDto[];
  jsPackages: JsPackageDto[];
  onChange: (nextImports: ScriptImportRef[]) => void;
}

export function ScriptImportsGear({
  imports,
  scriptModules,
  jsPackages,
  onChange,
}: ScriptImportsGearProps) {
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="xs"
        onClick={() => setDialogOpen(true)}
        className="text-muted-foreground"
        title="脚本依赖配置"
      >
        <Settings className="h-3.5 w-3.5" />
        {imports.length > 0 && (
          <span className="font-mono text-[10px] font-semibold text-primary tabular-nums">
            {imports.length}
          </span>
        )}
      </Button>

      <ScriptDependencyDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        imports={imports}
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        onConfirm={onChange}
      />
    </>
  );
}
