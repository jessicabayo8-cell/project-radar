import { useState } from 'react';
import {
  Award,
  BookOpen,
  HeartHandshake,
  Lightbulb,
  ScanLine,
  School,
  Sparkles,
} from 'lucide-react';

const DEVELOPER_PHOTO_URL =
  'https://www.dropbox.com/scl/fi/8px6k8hhjnwi3zq5f26nv/783036050_4529877643949118_611670004913715474_n.jpg?rlkey=omdmkyy5v37jy015gqn90yyb3&st=18l4mzz2&raw=1';

export function AboutPage() {
  const [imgError, setImgError] = useState(false);

  return (
    <section className="about-shell">
      {/* ── Hero Banner ── */}
      <div className="about-hero">
        <div className="about-hero-glow" aria-hidden="true" />
        <div className="about-hero-content">
          <span className="about-hero-badge">
            <ScanLine size={15} />
            Project KEYPOP
          </span>
          <h1 className="about-hero-title">
            Project KEYPOP —{' '}
            <span className="about-hero-highlight">
              Knowledge Evaluation and Yield Profiling for Optimized Pedagogy.
            </span>
          </h1>
          <p className="about-hero-subtitle">
            <strong>Knowledge Evaluation:</strong> Fast OMR answer sheet scanning, online quizzing, and automated checking.{' '}
            <strong>Yield Profiling:</strong> Instant MPS, Least Mastered Skills (LMS), Pre/Post-Test gain, and item-level distractor patterns.{' '}
            <strong>Optimized Pedagogy:</strong> Root-cause error diagnosis paired with actionable remediation strategies —{' '}
            <em>Para sa Bata, Para sa Paaralan.</em>
          </p>
        </div>
      </div>

      {/* ── Developer Profile Card ── */}
      <div className="about-profile-card">
        <div className="about-photo-col">
          <div className="about-photo-ring">
            {!imgError ? (
              <img
                src={DEVELOPER_PHOTO_URL}
                alt="Randy A. de Guzman — KeyPop Developer"
                className="about-photo-img"
                onError={() => setImgError(true)}
              />
            ) : (
              <div className="about-photo-fallback" aria-label="Randy A. de Guzman">
                RG
              </div>
            )}
          </div>
          <div className="about-role-pill">
            <Award size={14} />
            <span>KeyPop Creator &amp; Developer</span>
          </div>
        </div>

        <div className="about-bio-col">
          <div className="about-dev-eyebrow">Meet the Developer</div>
          <h2 className="about-dev-name">Randy A. de Guzman</h2>
          <div className="about-dev-title">
            <BookOpen size={16} />
            <span>Teacher II &bull; English Teacher</span>
          </div>

          <div className="about-bio-paragraphs">
            <p>
              As a dedicated <strong>Teacher II</strong> and <strong>English Teacher</strong>,{' '}
              <strong>Randy A. de Guzman</strong> understands firsthand the daily challenges
              educators face—balancing lesson preparation, classroom instruction, paper
              checking, and individualized learner support.
            </p>
            <p>
              Driven by a passion for practical educational innovation, he envisioned and
              developed <strong>KeyPop</strong> to turn everyday smartphones and laptops into
              fast, accurate Optical Mark Recognition (OMR) scanners. Instead of spending late
              nights manually checking answer sheets, teachers can grade papers in seconds and
              focus on what truly matters: <em>teaching, mentoring, and inspiring students</em>.
            </p>
            <p>
              Every feature in KeyPop—from flexible 20-, 25-, 50-, and 60-item sheets to instant
              item analysis and class reports—is built with one purpose at heart:{' '}
              <strong>para sa bata at para sa paaralan</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* ── Core Mission Pillars ── */}
      <div className="about-pillars-grid">
        <article className="about-pillar-card">
          <div className="about-pillar-icon">
            <HeartHandshake size={22} />
          </div>
          <h3>Para sa Bata</h3>
          <p>
            Immediate, accurate test feedback helps learners see where they excel and where they
            need support—building confidence and mastery without long waiting times.
          </p>
        </article>

        <article className="about-pillar-card">
          <div className="about-pillar-icon">
            <Lightbulb size={22} />
          </div>
          <h3>Teacher-Led Innovation</h3>
          <p>
            Designed inside a real classroom perspective, KeyPop removes repetitive manual
            checking so educators can pour more energy into creative teaching and coaching.
          </p>
        </article>

        <article className="about-pillar-card">
          <div className="about-pillar-icon">
            <School size={22} />
          </div>
          <h3>Para sa Paaralan</h3>
          <p>
            No expensive proprietary machines needed—schools can adopt modern, paper-smart
            assessment workflows using the devices teachers already have.
          </p>
        </article>
      </div>

      {/* ── Closing Quote ── */}
      <div className="about-quote-banner">
        <Sparkles size={20} className="about-quote-icon" />
        <blockquote className="about-quote-text">
          &ldquo;True innovation in education is not just about technology—it is about lifting
          the load off teachers so we can give our very best to every learner and to our
          school.&rdquo;
        </blockquote>
        <div className="about-quote-author">— Randy A. de Guzman, Teacher II</div>
      </div>
    </section>
  );
}
