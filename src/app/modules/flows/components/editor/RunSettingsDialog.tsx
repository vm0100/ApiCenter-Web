import { useMemo, useState } from 'react';
import { Button } from '@/app/shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/shared/components/ui/dialog';
import { Input } from '@/app/shared/components/ui/input';
import { Label } from '@/app/shared/components/ui/label';
import { SelectField } from '@/app/shared/components/ui/select-field';
import { buildFlowGroupPathOptions } from '@/app/shared/lib/flowUtils';
import { toast } from '@/app/shared/lib/toast';
import type { FlowDefinition, FlowGroupDto, FlowSettings } from '@/app/shared/types/apicenter';

const TRACE_MODE_OPTIONS = [
  { value: 'off', label: '关闭 (off)' },
  { value: 'on_error', label: '仅错误与慢请求 (on_error)' },
  { value: 'sampled', label: '按比例采样 (sampled)' },
  { value: 'all', label: '全量采集 (all)' },
];

export interface RunSettingsDialogProps {
  settings: FlowSettings;
  triggerType: FlowDefinition['triggerType'];
  groupId: string;
  groupTree: FlowGroupDto[];
  onOpenChange: (open: boolean) => void;
  onApply: (
    next: Pick<FlowSettings, 'traceMode' | 'timeoutMs' | 'slowThresholdMs' | 'traceSampleRate'> & {
      groupId: string;
    },
  ) => void;
}

export function RunSettingsDialog({
  settings,
  triggerType,
  groupId,
  groupTree,
  onOpenChange,
  onApply,
}: RunSettingsDialogProps) {
  const [traceMode, setTraceMode] = useState<FlowSettings['traceMode']>(settings.traceMode);
  const [timeoutMs, setTimeoutMs] = useState(String(settings.timeoutMs));
  const [slowThresholdMs, setSlowThresholdMs] = useState(String(settings.slowThresholdMs));
  const [traceSampleRate, setTraceSampleRate] = useState(String(settings.traceSampleRate));
  const [selectedGroupId, setSelectedGroupId] = useState(groupId);
  const groupOptions = useMemo(() => buildFlowGroupPathOptions(groupTree), [groupTree]);

  const handleApply = () => {
    const parsedTimeoutMs = Number(timeoutMs);
    if (!Number.isInteger(parsedTimeoutMs) || parsedTimeoutMs < 1) {
      toast.error('编排超时时间必须为大于 0 的整数');
      return;
    }
    const parsedSlowThresholdMs = Number(slowThresholdMs);
    if (!Number.isInteger(parsedSlowThresholdMs) || parsedSlowThresholdMs < 0) {
      toast.error('慢请求阈值必须为不小于 0 的整数');
      return;
    }
    let parsedSampleRate = settings.traceSampleRate;
    if (traceMode === 'sampled') {
      parsedSampleRate = Number(traceSampleRate);
      if (!Number.isFinite(parsedSampleRate) || parsedSampleRate < 0 || parsedSampleRate > 1) {
        toast.error('采样率必须位于 0 到 1 之间');
        return;
      }
    }
    onApply({
      traceMode,
      timeoutMs: parsedTimeoutMs,
      slowThresholdMs: parsedSlowThresholdMs,
      traceSampleRate: parsedSampleRate,
      groupId: selectedGroupId,
    });
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>运行设置</DialogTitle>
          <DialogDescription>调整编排超时、运行轨迹采集策略与慢请求阈值。</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {groupOptions.length > 0 && (
            <div className="space-y-1.5">
              <Label htmlFor="flow-setting-group">所属分组</Label>
              <SelectField
                id="flow-setting-group"
                className="w-full"
                value={selectedGroupId}
                onValueChange={setSelectedGroupId}
                options={groupOptions}
                placeholder="选择所属分组"
                ariaLabel="所属分组"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="flow-setting-trace-mode">轨迹采集模式 (traceMode)</Label>
            <SelectField
              id="flow-setting-trace-mode"
              value={traceMode}
              onValueChange={(next) => setTraceMode(next as FlowSettings['traceMode'])}
              options={TRACE_MODE_OPTIONS}
            />
          </div>

          {traceMode === 'sampled' && (
            <div className="space-y-1.5">
              <Label htmlFor="flow-setting-trace-sample-rate">采样率 (traceSampleRate 0~1)</Label>
              <Input
                id="flow-setting-trace-sample-rate"
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={traceSampleRate}
                onChange={(e) => setTraceSampleRate(e.target.value)}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="flow-setting-timeout-ms">编排超时毫秒 (timeoutMs)</Label>
            <Input
              id="flow-setting-timeout-ms"
              type="number"
              min={1}
              max={triggerType === 'cron' ? 1800000 : 120000}
              value={timeoutMs}
              onChange={(e) => setTimeoutMs(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="flow-setting-slow-threshold-ms">
              慢请求阈值毫秒 (slowThresholdMs)
            </Label>
            <Input
              id="flow-setting-slow-threshold-ms"
              type="number"
              min={0}
              value={slowThresholdMs}
              onChange={(e) => setSlowThresholdMs(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button type="button" onClick={handleApply}>
            确认
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
