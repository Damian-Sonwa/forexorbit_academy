/**
 * About Page
 * Information about ForexOrbit Academy
 */

import Header from '@/components/Header';
import { PageSeo } from '@/components/Seo';
import Footer from '@/components/Footer';
import Link from 'next/link';

export default function About() {
  return (
    <div className="min-h-screen flex flex-col">
      <PageSeo path="/about" />
      <Header />
      
      <main className="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-12 text-center">
          <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">About ForexOrbit Academy</h1>
          <p className="text-lg text-gray-600 dark:text-gray-400">
            An online forex trading education and practice platform
          </p>
        </div>

        {/* Mission Section */}
        <section className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-8 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Our Mission</h2>
          <p className="text-gray-600 dark:text-gray-400 leading-relaxed">
            ForexOrbit Academy teaches forex trading to learners at every level. We combine structured courses, a
            practice desk with virtual funds on a simulated market, and written feedback from instructors, so you can
            build your skills and your routine before you risk real money.
          </p>
        </section>

        {/* What We Offer */}
        <section className="bg-white dark:bg-gray-800 rounded-xl shadow-md p-8 mb-8">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">What We Offer</h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Comprehensive Courses</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Structured courses covering everything from Forex basics to advanced trading strategies, 
                technical analysis, and risk management.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Interactive Learning</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Video lessons, quizzes, and interactive content designed to reinforce your understanding 
                and track your progress.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Expert Consultations</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Get personalized guidance from experienced instructors through one-on-one consultation sessions.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Community Support</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Connect with fellow traders in level-based community rooms, share insights, and learn together.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">A Practice Desk</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Trade a simulated market with virtual funds and keep a journal. Instructors review your practice
                trades and tasks in writing. The desk never places a real order.
              </p>
            </div>

            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-3">Free Lessons to Start</h3>
              <p className="text-gray-600 dark:text-gray-400">
                A free course on spotting forex scams, and free lesson previews, let you try the teaching before
                you pay for anything.
              </p>
            </div>
          </div>
        </section>

        {/* CTA */}
        <div className="bg-primary-50 dark:bg-primary-900/20 rounded-xl p-8 text-center">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">Ready to Start Learning?</h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6">
            Join ForexOrbit Academy today and begin your journey to Forex trading mastery.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/signup"
              className="px-6 py-3 bg-primary-500 hover:bg-primary-400 text-neutral-950 rounded-lg font-semibold transition-colors"
            >
              Sign Up Free
            </Link>
            <Link
              href="/courses"
              className="px-6 py-3 bg-white dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-900 dark:text-white border border-gray-300 dark:border-gray-600 rounded-lg font-semibold transition-colors"
            >
              Browse Courses
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}




