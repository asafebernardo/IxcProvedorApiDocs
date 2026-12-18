# Documentação Não Oficial — API IXC Provedor

> **Aviso:** Este é um repositório **não oficial** mantido pela comunidade. Não possui vínculo, endosso ou afiliação com a IXC Soft. Para a documentação oficial, consulte sempre os canais oficiais do IXC Provedor.

Documentação técnica, exemplos de requisições e referências da API do **IXC Provedor (IXC Soft)** organizados de forma clara e acessível para facilitar integrações por desenvolvedores, provedores de internet (ISPs) e sistemas de terceiros.

---

## Sobre o Projeto

O objetivo deste projeto é centralizar informações práticas sobre os endpoints, parâmetros, autenticação e respostas da API do IXC Provedor, incluindo exemplos reais de uso que costumam gerar dúvidas no dia a dia de integração.

* **URL da documentação online:** `https://seu-dominio-aqui.com` *(opcional)*
* **Status:** Em construção contínua pela comunidade

---

## Índice

- [Autenticação](#autenticação)
- [Formato das Requisições](#formato-das-requisições)
- [Principais Módulos / Endpoints](#principais-módulos--endpoints)
- [Exemplo Rápido (cURL)](#exemplo-rápido-curl)
- [Como Contribuir](#como-contribuir)
- [Aviso Legal](#aviso-legal)

---

## Autenticação

A API do IXC Provedor utiliza autenticação via **Basic Auth** utilizando o token gerado no painel do sistema (no formato `ID:TOKEN` codificado em Base64) e o cabeçalho `ixcsoft` para definir a ação (`listar`, `inserir`, `editar`, `excluir`).

```http
Authorization: Basic <base64(id:token)>
Content-Type: application/json
ixcsoft: listar
