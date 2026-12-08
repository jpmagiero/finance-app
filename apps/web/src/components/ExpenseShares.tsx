import { expenseShareSchema } from "@finance/shared";
import { Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { api } from "../lib/api";
import type { Account, Catalogs, Transaction } from "../lib/models";
import { amountInput, cents, money, today } from "../lib/money";
import { Modal } from "./Modal";

let nextShareKey = 0;

function newShare(personId = "") {
  return { key: ++nextShareKey, personId, amount: "" };
}

export function ExpenseShareForm({
  data,
  householdId,
  userId,
  onBack,
  onClose,
  onSaved,
}: {
  data: Catalogs;
  householdId: string;
  userId: string;
  onBack: () => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const people = data.people.filter((person) => person.isActive && person.userId);
  const [shares, setShares] = useState(() => [
    newShare(people.find((person) => person.userId === userId)?.id),
    newShare(),
  ]);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function splitEqually() {
    setError("");
    try {
      const total = BigInt(cents(amount));
      const count = BigInt(shares.length);
      if (total < count)
        throw new Error("O total precisa dar pelo menos um centavo para cada pessoa.");
      const share = total / count;
      const remainder = total % count;
      setShares(
        shares.map((item, index) => ({
          ...item,
          amount: amountInput(Number(share + (BigInt(index) < remainder ? 1n : 0n))),
        })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Confira o total.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const input = expenseShareSchema.safeParse({
        householdId,
        description: form.get("description"),
        transactionDate: form.get("date"),
        categoryId: form.get("categoryId") || null,
        payeeId: form.get("payeeId") || null,
        amountCents: cents(amount),
        shares: shares.map((share) => ({
          personId: share.personId,
          amountCents: cents(share.amount),
        })),
      });
      if (!input.success)
        throw new Error(input.error.issues.map((issue) => issue.message).join(" "));
      await api("/transactions/expense-shares", { method: "POST", body: input.data });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao criar o rateio.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Dividir despesa entre pessoas" onClose={onClose} busy={busy}>
      {people.length < 2 ? (
        <div className="form-stack">
          <p>Para ratear uma despesa, a casa precisa ter duas ou mais pessoas com login ativo.</p>
          <button type="button" className="secondary-button" onClick={onBack}>
            Voltar ao lançamento
          </button>
        </div>
      ) : (
        <form className="form-stack" onSubmit={submit}>
          <fieldset disabled={busy}>
            <label>
              Descrição
              <input name="description" required maxLength={180} />
            </label>
            <div className="form-grid">
              <label>
                Valor total ({data.settings.currency})
                <input
                  name="total"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  inputMode="decimal"
                  required
                />
              </label>
              <label>
                Data
                <input
                  name="date"
                  type="date"
                  required
                  defaultValue={today(data.settings.timezone)}
                />
              </label>
            </div>
            <div className="form-grid">
              <label>
                Categoria
                <select name="categoryId">
                  <option value="">Sem categoria</option>
                  {data.categories
                    .filter((category) => category.type === "expense" && !category.isArchived)
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Favorecido
                <select name="payeeId">
                  <option value="">Não informado</option>
                  {data.payees.map((payee) => (
                    <option key={payee.id} value={payee.id}>
                      {payee.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3>Participantes</h3>
            <p className="hint">Cada pessoa escolhe a conta e confirma a própria parte.</p>
            {shares.map((share, index) => (
              <div className="split-row" key={share.key}>
                <label>
                  Pessoa {index + 1}
                  <select
                    required
                    value={share.personId}
                    onChange={(event) =>
                      setShares(
                        shares.map((row) =>
                          row.key === share.key ? { ...row, personId: event.target.value } : row,
                        ),
                      )
                    }
                  >
                    <option value="">Selecione</option>
                    {people
                      .filter(
                        (person) =>
                          !shares.some(
                            (row) => row.key !== share.key && row.personId === person.id,
                          ),
                      )
                      .map((person) => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Valor da parte {index + 1}
                  <input
                    required
                    inputMode="decimal"
                    value={share.amount}
                    onChange={(event) =>
                      setShares(
                        shares.map((row) =>
                          row.key === share.key ? { ...row, amount: event.target.value } : row,
                        ),
                      )
                    }
                  />
                </label>
                {shares.length > 2 && (
                  <button
                    className="icon-button danger"
                    type="button"
                    aria-label={`Remover pessoa ${index + 1}`}
                    onClick={() => setShares(shares.filter((row) => row.key !== share.key))}
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>
            ))}
            <div className="form-actions">
              {shares.length < people.length && (
                <button
                  className="text-button"
                  type="button"
                  onClick={() => setShares([...shares, newShare()])}
                >
                  <Plus size={16} /> Adicionar pessoa
                </button>
              )}
              <button className="text-button" type="button" onClick={splitEqually}>
                Dividir igualmente
              </button>
            </div>
          </fieldset>
          {error && (
            <p className="error-banner" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={onBack}>
              Voltar
            </button>
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? "Salvando…" : "Criar rateio"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function ExpenseShareConfirmation({
  share,
  accounts,
  onClose,
  onSaved,
}: {
  share: Transaction;
  accounts: Account[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const available = accounts.filter(
    (account) => !account.isArchived && account.currency === share.expenseShareCurrency,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const accountId = new FormData(event.currentTarget).get("accountId");
    setError("");
    setBusy(true);
    try {
      await api(`/transactions/${share.id}/share-confirmation`, {
        method: "POST",
        body: { accountId },
      });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao confirmar sua parte.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Confirmar minha parte" onClose={onClose} busy={busy}>
      <form onSubmit={confirm} className="form-stack">
        <p>
          {share.description} ·{" "}
          <strong>{money(share.amountCents, share.expenseShareCurrency ?? undefined)}</strong>
        </p>
        {available.length > 0 ? (
          <label>
            Conta para débito
            <select required name="accountId" disabled={busy}>
              <option value="">Selecione</option>
              {available.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            Cadastre uma conta pessoal em {share.expenseShareCurrency} em Cadastros → Contas para
            confirmar.
          </p>
        )}
        {error && (
          <p className="error-banner" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={busy}>
            Voltar
          </button>
          <button className="primary-button" type="submit" disabled={busy || !available.length}>
            Confirmar débito
          </button>
        </div>
      </form>
    </Modal>
  );
}
