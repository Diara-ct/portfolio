'use strict';
// Envoi d'e-mails transactionnels (réinitialisation du mot de passe, codes d'accès).
// À configurer avec SMTP_URL (ex. smtps://utilisateur:motdepasse@smtp.fournisseur.com:465) et MAIL_FROM.
const nodemailer = require('nodemailer');

let transport = null;
if (process.env.SMTP_URL) transport = nodemailer.createTransport(process.env.SMTP_URL);

const configured = () => !!transport;

async function sendMail(to, subject, text) {
  if (!transport) {
    // Pas de faux envoi : on indique clairement que l'e-mail n'a pas pu partir.
    console.warn(`[mail] SMTP non configuré — e-mail non envoyé à ${to.replace(/(.).+(@.+)/, '$1***$2')} : ${subject}`);
    return false;
  }
  await transport.sendMail({ from: process.env.MAIL_FROM || 'GirlySpace <no-reply@girlyspace.app>', to, subject, text });
  return true;
}

module.exports = { sendMail, configured };
