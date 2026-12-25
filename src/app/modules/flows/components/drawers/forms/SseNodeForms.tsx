import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { ParamMappingEditor } from '../../expression/ParamMappingEditor';
import type { FlowNode } from '@/app/shared/types/apicenter';
import type { NodeFormBaseProps } from '../nodeFormTypes';

const DATA_MODE_OPTIONS = [
  { value: 'json', label: 'JSON 序列化' },
  { value: 'raw', label: '原始文本 (raw)' },
];

export function SseEmitForm({
  node,
  variables,
  scriptModules,
  jsPackages,
  readOnly,
  mutate,
}: NodeFormBaseProps<Extract<FlowNode, { type: 'sse_emit' }>>) {
  return (
    <section className="space-y-3.5">
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="事件名 (event)"
        layout="horizontal"
        expectedType="string"
        value={node.config.event ?? { sourceType: 'const', value: 'message' }}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'sse_emit') d.config.event = v;
          })
        }
        variables={variables}
        compact
      />
      <ParamMappingEditor
        scriptModules={scriptModules}
        jsPackages={jsPackages}
        label="事件 ID (id)"
        layout="horizontal"
        expectedType="string"
        value={node.config.id ?? { sourceType: 'const', value: '' }}
        onChange={(v) =>
          mutate((d) => {
            if (d.type === 'sse_emit') d.config.id = v;
          })
        }
        variables={variables}
        compact
      />
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">数据模式</Label>
        <div className="min-w-0 flex-1">
          <SelectField
            value={node.config.dataMode ?? 'json'}
            disabled={readOnly}
            onValueChange={(next) =>
              mutate((d) => {
                if (d.type === 'sse_emit') d.config.dataMode = next as 'json' | 'raw';
              })
            }
            options={DATA_MODE_OPTIONS}
            ariaLabel="SSE 数据模式"
          />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Label className="w-20 shrink-0 text-[11.5px] text-muted-foreground">重连间隔</Label>
        <div className="min-w-0 flex-1">
          <Input
            type="number"
            value={node.config.retryMs ?? ''}
            placeholder="可选，单位 ms"
            disabled={readOnly}
            onChange={(e) =>
              mutate((d) => {
                if (d.type === 'sse_emit') {
                  d.config.retryMs = e.target.value === '' ? null : Number(e.target.value);
                }
              })
            }
            className="font-mono"
          />
        </div>
      </div>
      <div className="border-t border-border/70 pt-3.5">
        <ParamMappingEditor
          scriptModules={scriptModules}
          jsPackages={jsPackages}
          label="推送数据 (data)"
          layout="horizontal"
          value={node.config.data ?? { sourceType: 'const', value: {} }}
          onChange={(v) =>
            mutate((d) => {
              if (d.type === 'sse_emit') d.config.data = v;
            })
          }
          variables={variables}
          compact
        />
      </div>
    </section>
  );
}
