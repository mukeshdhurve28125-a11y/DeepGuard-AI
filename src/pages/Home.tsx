import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  AudioWaveform,
  Cpu,
  Eye,
  FileSearch,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import type { PageRoute } from '../types/detection';
import { Navbar } from '../components/Navbar';

import heroForensicImg from '../assets/images/hero_forensic_scan_1795890299266.jpg';
import pipelineVisualImg from '../assets/images/multimodal_pipeline_visual_1795890299522.jpg';

interface HomeProps {
  onNavigate: (route: PageRoute) => void;
}

const HERO_IMAGE_PATH = heroForensicImg;
const PIPELINE_IMAGE_PATH = pipelineVisualImg;

export function Home({ onNavigate }: HomeProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [pipelineImgFailed, setPipelineImgFailed] = useState(false);

  const modalities = [
    {
      index: '01.',
      title: 'Visual Detection',
      subtitle: 'ResNet18 & Facial Region Interface',
      description:
        'Validates image and video container headers, extracts frame metadata, and routes crops to configured ResNet18 deepfake backbones—reporting MODEL_NOT_CONFIGURED honestly when weights are absent.',
      icon: Eye,
      route: 'image-detection' as PageRoute,
    },
    {
      index: '02.',
      title: 'Audio Detection',
      subtitle: 'CNN Acoustic & Mel Spectrogram Interface',
      description:
        'Inspects MP3/WAV headers (sample rate, bit depth, channels) and bridges to configured CNN spectrogram models to detect vocoder and neural speech synthesis.',
      icon: AudioWaveform,
      route: 'audio-detection' as PageRoute,
    },
    {
      index: '03.',
      title: 'Audio-Visual Synchronization',
      subtitle: 'Cross-Modal Temporal Alignment',
      description:
        'Evaluates paired video and audio tracks through a modular fusion pipeline alongside optional non-diagnostic Gemini contextual media observations for human analysts.',
      icon: Activity,
      route: 'video-detection' as PageRoute,
    },
  ];

  const keyCapabilities = [
    {
      title: 'Zero-Fabrication Model Registry',
      detail:
        'Tracks visual, acoustic, and AV-sync detector endpoints transparently. Never invents fake probabilities when validated weights are unconfigured.',
      icon: Cpu,
    },
    {
      title: 'Video, Audio & Image Support',
      detail:
        'Inspects MP4, MOV, AVI, and MKV video containers, MP3 and WAV audio recordings, and JPG/PNG still imagery with magic-byte verification.',
      icon: FileSearch,
    },
    {
      title: 'Cloud Firestore & PDF Reports',
      detail:
        'Persists user-owned verification history in Cloud Firestore with hardened security rules and exports downloadable PDF forensic reports.',
      icon: ShieldCheck,
    },
    {
      title: 'Gemini Contextual Observations',
      detail:
        'Server-side Gemini (gemini-4-hydrogen) summarizes visible and audible quality cues for human review while remaining strictly separated from deepfake scoring.',
      icon: Layers,
    },
  ];

  const techStack = [
    { layer: 'Frontend Platform', tech: 'React · TypeScript · Tailwind CSS · Recharts · Lucide' },
    { layer: 'Backend Runtime', tech: 'Node.js · Express · Secure File & SSRF Guards' },
    { layer: 'Auth & Persistence', tech: 'Firebase Authentication · Cloud Firestore (Hardened Rules)' },
    { layer: 'Multimodal AI Context', tech: 'Server-Side Gemini API (@google/genai · gemini-4-hydrogen)' },
    { layer: 'Deepfake Model Hooks', tech: 'Modular Model Registry (Visual · Audio · AV-Sync)' },
  ];

  return (
    <div className="min-h-screen bg-[#080D18] text-[#F8FAFC]">
      <Navbar currentRoute="home" onNavigate={onNavigate} />

      <main>
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-slate-800/80 cyber-grid-bg">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-32 right-0 h-96 w-96 rounded-full bg-[#10B981]/10 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-transparent via-[#10B981]/10 to-transparent cyber-scan-line"
          />

          <div className="mx-auto max-w-7xl px-6 py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-10 lg:gap-12">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-medium tracking-wide text-[#34D399]">
                  Multimodal Audio-Visual Media Verification Platform
                </p>

                <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold leading-[1.1] tracking-tight text-[#F8FAFC] text-balance">
                  Detect Deepfakes Before They Deceive You.
                </h1>

                <p className="mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-[#94A3B8]">
                  Protect digital trust with structured multimodal verification. Inspect videos,
                  images, and audio with cryptographic fingerprinting, modular detector hooks, and
                  explainable reporting.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('detection')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#10B981] px-6 py-3 text-sm font-semibold text-[#080D18] transition-colors hover:bg-[#34D399] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                  >
                    Analyze Media
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('dashboard')}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700 bg-[#101827] px-6 py-3 text-sm font-semibold text-[#F8FAFC] transition-colors hover:border-slate-600 hover:bg-[#141F30] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
                  >
                    Open Dashboard
                  </button>
                </div>

                <p className="mt-6 text-xs leading-relaxed text-[#94A3B8]">
                  DeepGuard AI provides AI-assisted verification workflows and reports
                  MODEL_NOT_CONFIGURED whenever validated deepfake model weights are unavailable.
                </p>
              </div>

              <div className="lg:col-span-6 flex items-stretch">
                <div className="relative w-full overflow-hidden rounded-xl border border-slate-800 bg-[#101827] min-h-[280px]">
                  {!heroImgFailed ? (
                    <img
                      src={HERO_IMAGE_PATH}
                      alt="DeepGuard AI facial mesh and acoustic waveform forensic analysis visualization"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-gradient-to-br from-[#101827] to-[#080D18] p-8 text-center">
                      <ShieldCheck className="h-12 w-12 text-[#10B981]" />
                      <p className="mt-3 font-display text-lg font-semibold text-[#F8FAFC]">
                        Multimodal Verification Engine
                      </p>
                      <p className="mt-1 text-xs text-[#94A3B8]">
                        Visual · Audio · AV Sync · Gemini Context
                      </p>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080D18]/85 via-transparent to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#F8FAFC]">
                    <span>Supported Inputs: MP4 · MOV · AVI · MKV · MP3 · WAV · JPG · PNG</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works & Multimodal Pipeline */}
        <section className="mx-auto max-w-7xl px-6 py-16 lg:py-20 border-b border-slate-800/80">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-xs font-medium text-[#34D399]">Modular Verification Pipeline</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC] text-balance">
                Dedicated analyzers for video, image, audio, and multimodal sync.
              </h2>
              <p className="text-sm leading-relaxed text-[#94A3B8]">
                Every upload passes strict binary magic-byte validation, SHA-256 hashing, and
                modular stream routing across Visual, Acoustic, and Audio-Visual Synchronization
                services before generating a verifiable assessment report.
              </p>

              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#101827]">
                {!pipelineImgFailed ? (
                  <img
                    src={PIPELINE_IMAGE_PATH}
                    alt="Isometric multimodal audio-visual processing pipeline"
                    referrerPolicy="no-referrer"
                    onError={() => setPipelineImgFailed(true)}
                    className="aspect-video w-full object-cover"
                  />
                ) : (
                  <div className="flex aspect-video items-center justify-center bg-[#101827] p-6 text-center">
                    <p className="text-xs text-[#94A3B8]">
                      Visual Stream + Audio Stream + Cross-Modal Sync Fusion
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-[#141F30]">
              {modalities.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.index} className="p-6 sm:p-7 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-[#101827] text-[#10B981]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="font-mono text-xs text-[#34D399]">{item.index}</span>
                          <h3 className="text-base font-semibold text-[#F8FAFC]">{item.title}</h3>
                          <span className="text-xs text-[#94A3B8]">· {item.subtitle}</span>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-[#94A3B8]">
                          {item.description}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(item.route)}
                      className="shrink-0 text-xs font-medium text-[#10B981] hover:text-[#34D399]"
                    >
                      Open →
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Key Capabilities & Technology Stack */}
        <section className="mx-auto max-w-7xl px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <p className="text-xs font-medium text-[#34D399]">Platform Capabilities</p>
                <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC] text-balance">
                  Built on Node.js, Firebase Auth, Cloud Firestore, and Gemini.
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {keyCapabilities.map((cap) => {
                  const Icon = cap.icon;
                  return (
                    <div
                      key={cap.title}
                      className="rounded-xl border border-slate-800 bg-[#141F30] p-5"
                    >
                      <Icon className="h-5 w-5 text-[#10B981]" />
                      <h3 className="mt-3 text-base font-semibold text-[#F8FAFC]">{cap.title}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">{cap.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#101827] p-6">
              <h3 className="text-base font-semibold text-[#F8FAFC]">Technology Architecture</h3>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Full-stack verification architecture engineered inside Google AI Studio Build Mode.
              </p>

              <div className="mt-5 divide-y divide-slate-800/80">
                {techStack.map((row) => (
                  <div key={row.layer} className="py-3.5">
                    <p className="text-xs font-medium text-[#34D399]">{row.layer}</p>
                    <p className="mt-0.5 text-sm text-[#F8FAFC]">{row.tech}</p>
                  </div>
                ))}
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#10B981] hover:text-[#34D399]"
                >
                  Inspect Model Registry &amp; Architecture
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 bg-[#101827] px-6 py-10">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold text-[#F8FAFC]">DeepGuard AI</p>
            <p className="mt-1 text-xs text-[#94A3B8]">
              A Multimodal Deepfake Detection System Using Audio-Visual Deep Learning.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#94A3B8]">
            <button type="button" onClick={() => onNavigate('dashboard')} className="hover:text-[#F8FAFC]">
              Dashboard
            </button>
            <button type="button" onClick={() => onNavigate('detection')} className="hover:text-[#F8FAFC]">
              Multimodal Detection
            </button>
            <button type="button" onClick={() => onNavigate('url-analysis')} className="hover:text-[#F8FAFC]">
              URL Analysis
            </button>
            <button type="button" onClick={() => onNavigate('content-safety')} className="hover:text-[#F8FAFC]">
              Content Safety
            </button>
            <button type="button" onClick={() => onNavigate('about')} className="hover:text-[#F8FAFC]">
              About
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
