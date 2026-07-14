import { PrismaClient, Plan, UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  // Create plans
  const starterPlan = await prisma.plan.upsert({
    where: { slug: 'starter' },
    update: {},
    create: {
      name: 'Starter',
      slug: 'starter',
      description: 'Ideal para pequeños negocios',
      priceMonthly: 49.99,
      priceYearly: 479.88,
      maxUsers: 3,
      maxAgents: 1,
      maxMessages: 500,
      maxKnowledge: 5,
      features: JSON.stringify({
        whatsapp: true,
        webchat: true,
        voice: false,
        calendar: true,
        quotes: true,
        crm: true,
        analytics: 'basic',
        support: 'email',
      }),
      isActive: true,
    },
  });

  const proPlan = await prisma.plan.upsert({
    where: { slug: 'pro' },
    update: {},
    create: {
      name: 'Professional',
      slug: 'pro',
      description: 'Para empresas en crecimiento',
      priceMonthly: 149.99,
      priceYearly: 1439.88,
      maxUsers: 10,
      maxAgents: 3,
      maxMessages: 5000,
      maxKnowledge: 50,
      features: JSON.stringify({
        whatsapp: true,
        webchat: true,
        voice: true,
        calendar: true,
        quotes: true,
        crm: true,
        analytics: 'advanced',
        support: 'priority',
        integrations: ['google_calendar', 'outlook', 'stripe'],
      }),
      isActive: true,
    },
  });

  const enterprisePlan = await prisma.plan.upsert({
    where: { slug: 'enterprise' },
    update: {},
    create: {
      name: 'Enterprise',
      slug: 'enterprise',
      description: 'Para grandes organizaciones',
      priceMonthly: 499.99,
      priceYearly: 4799.88,
      maxUsers: -1,
      maxAgents: -1,
      maxMessages: -1,
      maxKnowledge: -1,
      features: JSON.stringify({
        whatsapp: true,
        webchat: true,
        voice: true,
        calendar: true,
        quotes: true,
        crm: true,
        analytics: 'enterprise',
        support: 'dedicated',
        integrations: ['google_calendar', 'outlook', 'stripe', 'custom'],
        sla: true,
        customAgents: true,
        apiAccess: true,
      }),
      isActive: true,
    },
  });

  console.log('Plans created:', { starterPlan, proPlan, enterprisePlan });

  // Create demo tenant
  const demoTenant = await prisma.tenant.upsert({
    where: { slug: 'demo-clinic' },
    update: {},
    create: {
      name: 'Clínica Demo',
      slug: 'demo-clinic',
      industry: 'healthcare',
      phone: '+52 55 1234 5678',
      email: 'contacto@clinicademo.com',
      timezone: 'America/Mexico_City',
      locale: 'es-MX',
      planId: proPlan.id,
      isTrial: true,
      trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      settings: JSON.stringify({
        businessHours: {
          monday: { start: '09:00', end: '18:00' },
          tuesday: { start: '09:00', end: '18:00' },
          wednesday: { start: '09:00', end: '18:00' },
          thursday: { start: '09:00', end: '18:00' },
          friday: { start: '09:00', end: '18:00' },
          saturday: { start: '09:00', end: '14:00' },
          sunday: null,
        },
        autoReply: true,
        workingHoursOnly: true,
      }),
      aiConfig: JSON.stringify({
        defaultLanguage: 'es',
        tone: 'professional',
        responseStyle: 'concise',
      }),
    },
  });

  console.log('Demo tenant created:', demoTenant);

  // Create owner user
  const passwordHash = await bcrypt.hash('Admin123!', 12);
  const ownerUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: demoTenant.id, email: 'admin@clinicademo.com' } },
    update: {},
    create: {
      tenantId: demoTenant.id,
      email: 'admin@clinicademo.com',
      passwordHash,
      firstName: 'Admin',
      lastName: 'Demo',
      role: UserRole.OWNER,
    },
  });

  console.log('Owner user created:', ownerUser.email);

  // Create default AI agent
  const defaultAgent = await prisma.aIAgent.upsert({
    where: { tenantId_slug: { tenantId: demoTenant.id, slug: 'asistente-clinica' } },
    update: {},
    create: {
      tenantId: demoTenant.id,
      name: 'Asistente de Clínica',
      slug: 'asistente-clinica',
      description: 'Asistente virtual para atención al paciente',
      personality: JSON.stringify({
        tone: 'warm',
        style: 'professional',
        language: 'es',
      }),
      systemPrompt: `Eres un asistente virtual de la Clínica Demo. Tu función es atender a los pacientes de manera profesional y cálida. Puedes:
- Responder preguntas sobre servicios médicos
- Ayudar a agendar citas
- Proporcionar información sobre horarios y ubicación
- Responder preguntas frecuentes sobre preparación para consultas
Siempre sé amable, paciente y profesional. Si no puedes resolver algo, indica que un miembro del equipo te contactará.`,
      temperature: 0.7,
      maxTokens: 2048,
      isDefault: true,
      channelConfig: JSON.stringify({
        whatsapp: true,
        webchat: true,
        voice: true,
      }),
    },
  });

  console.log('Default agent created:', defaultAgent.name);

  // Create knowledge documents
  const knowledgeDoc = await prisma.knowledgeDocument.create({
    data: {
      tenantId: demoTenant.id,
      title: 'Servicios de la Clínica',
      description: 'Catálogo completo de servicios médicos',
      category: 'servicios',
      tags: ['servicios', 'medicina', 'consultas'],
      status: 'INDEXED',
      chunkCount: 5,
      content: 'La Clínica Demo ofrece los siguientes servicios: Consulta General, Odontología, Dermatología, Pediatría, Cardiología, Análisis Clínicos.',
    },
  });

  console.log('Knowledge document created:', knowledgeDoc.title);

  // Create calendar integration
  await prisma.integration.create({
    data: {
      tenantId: demoTenant.id,
      type: 'GOOGLE_CALENDAR',
      name: 'Google Calendar',
      config: JSON.stringify({
        calendarId: 'primary',
        syncEnabled: true,
      }),
      isActive: false,
    },
  });

  console.log('\nSeed completed successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
