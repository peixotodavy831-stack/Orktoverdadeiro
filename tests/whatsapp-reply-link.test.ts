import test from 'node:test';
import assert from 'node:assert/strict';
import { whatsappPhoneDigits, whatsappReplyLink } from '../src/product/whatsapp-reply-link.js';

test('número brasileiro sem código do país ganha o 55', () => {
  assert.equal(whatsappPhoneDigits('(61) 99999-0001'), '5561999990001');
  assert.equal(whatsappPhoneDigits('61 3333-4444'), '556133334444');
  assert.equal(whatsappPhoneDigits('061 99999-0001'), '5561999990001');
});

test('número com código do país fica como está', () => {
  assert.equal(whatsappPhoneDigits('+55 61 99999-0001'), '5561999990001');
  assert.equal(whatsappPhoneDigits('5561999990001'), '5561999990001');
  assert.equal(whatsappPhoneDigits('+1 415 555 0100'), '14155550100');
  assert.equal(whatsappPhoneDigits('00351 912 345 678'), '351912345678');
});

test('telefone vazio ou inválido não gera link', () => {
  for (const phone of [null, undefined, '', '   ', 'abc', '12345', '+1234567890123456']) {
    assert.equal(whatsappReplyLink(phone, 'Oi'), null, String(phone));
  }
});

test('o texto da resposta vai codificado no link', () => {
  assert.equal(
    whatsappReplyLink('61999990001', '  Olá, João! Seu orçamento: R$ 1.200 & frete grátis?  '),
    'https://wa.me/5561999990001?text=Ol%C3%A1%2C%20Jo%C3%A3o!%20Seu%20or%C3%A7amento%3A%20R%24%201.200%20%26%20frete%20gr%C3%A1tis%3F',
  );
});

test('sem texto, o link só abre a conversa', () => {
  assert.equal(whatsappReplyLink('61999990001'), 'https://wa.me/5561999990001');
  assert.equal(whatsappReplyLink('61999990001', '   '), 'https://wa.me/5561999990001');
});
