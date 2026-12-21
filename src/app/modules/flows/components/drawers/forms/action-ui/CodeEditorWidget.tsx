import { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Sparkles } from 'lucide-react';
import { analyzeConnectionAction } from '@/app/modules/connections/api';
import { LightCodeEditor } from '@/app/shared/editor';
import { Button } from '@/app/shared/components/ui/button';
import { getByDotPath, setByDotPath } from '@/app/shared/lib/connectorSchemaUtils';
import { toast } from '@/app/shared/lib/toast';
import type {
  ActionUiField,
  ConnectorActionDiagnostic,
  ParamMappingSpec,
} from '@/app/shared/types/apicenter';
import { asRecord } from './shared';

export function CodeEditorWidget({
  field,
  value,
  onChange,
  props,
  connectionCode,
  actionCode,
  config,
  onUpdateConfig,
  readOnly,
}: {
  field: ActionUiField;
  value: string;
  onChange: (next: string) => void;
  props: Record<string, unknown>;
  connectionCode: string;
  actionCode: string;
  config: Record<string, unknown>;
  onUpdateConfig: (updater: (draft: Record<string, unknown>) => Record<string, unknown>) => void;
  readOnly: boolean;
}) {
  const [analyzing, setAnalyzing] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ConnectorActionDiagnostic[]>([]);

  const completionCfg = asRecord(props.completion);
  const sourceBindPath =
    typeof completionCfg.sourceBindPath === 'string' ? completionCfg.sourceBindPath : 'inputs.params';
  const declaredParamNamesKey = JSON.stringify(
    Object.keys(asRecord(getByDotPath(config, sourceBindPath))),
  );
  const sqlCompletionContext = useMemo(
    () => ({ sqlParams: JSON.parse(declaredParamNamesKey) as string[] }),
    [declaredParamNamesKey],
  );

  const serverAnalyzeCfg = asRecord(props.serverAnalyze);
  const analyzeEnabled = Boolean(serverAnalyzeCfg.enabled);
  const analyzeLabel =
    typeof serverAnalyzeCfg.actionLabel === 'string' ? serverAnalyzeCfg.actionLabel : '识别 SQL 参数';
  const targetBindPath =
    typeof serverAnalyzeCfg.targetBindPath === 'string'
      ? serverAnalyzeCfg.targetBindPath
      : 'inputs.params';

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      const settingsPayload = {
        ...asRecord(config.settings),
        [field.bindPath.startsWith('settings.') ? field.bindPath.slice('settings.'.length) : 'sql']: value,
      };
      const result = await analyzeConnectionAction(connectionCode, actionCode, settingsPayload);
      setDiagnostics(result.diagnostics ?? []);

      const detected = result.detectedParameters ?? [];
      if (detected.length > 0) {
        onUpdateConfig((prev) => {
          const existingMap = { ...asRecord(getByDotPath(prev, targetBindPath)) };
          let addedCount = 0;
          for (const paramName of detected) {
            if (!existingMap[paramName]) {
              existingMap[paramName] = { sourceType: 'select', path: '' } satisfies ParamMappingSpec;
              addedCount++;
            }
          }
          if (addedCount > 0) {
            toast.success(`已补充 ${addedCount} 个 SQL 参数映射`);
          } else {
            toast.info('SQL 参数已全部存在映射');
          }
          return setByDotPath(prev, targetBindPath, existingMap);
        });
      } else if ((result.diagnostics ?? []).length === 0) {
        toast.info('未检测到 @param 参数');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="space-y-2">
      <LightCodeEditor
        value={value}
        readOnly={readOnly}
        onChange={(next) => {
          onChange(next);
          if (diagnostics.length > 0) setDiagnostics([]);
        }}
        headerTitle={field.label}
        language={typeof props.language === 'string' ? props.language.toUpperCase() : 'SQL'}
        rows={Number(props.minLines ?? 5)}
        placeholder={typeof props.placeholder === 'string' ? props.placeholder : undefined}
        completionContext={sqlCompletionContext}
        headerAfterCopy={
          analyzeEnabled && !readOnly ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={analyzing}
              onClick={handleAnalyze}
              className="text-primary hover:bg-primary/10 hover:text-primary"
            >
              <Sparkles className="h-3 w-3" />
              {analyzing ? '识别中...' : analyzeLabel}
            </Button>
          ) : undefined
        }
      />

      {diagnostics.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-border bg-muted/30 p-2.5 text-xs">
          {diagnostics.map((d, idx) => (
            <div
              key={`${d.code}-${idx}`}
              className={`flex items-start gap-2 ${
                d.severity === 'error' ? 'text-destructive' : 'text-amber-600'
              }`}
            >
              {d.severity === 'error' ? (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                <span className="font-mono font-semibold">[{d.code}]</span> {d.message}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
