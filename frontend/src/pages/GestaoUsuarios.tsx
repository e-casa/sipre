// src/pages/GestaoUsuarios.tsx
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { UserPlus, Pencil, Trash2 } from 'lucide-react';

type Usuario = {
  id: number;
  nome: string;
  email: string;
  perfil: 'admin' | 'acompanhamento';
  ativo: number;
  total_escolas: number;
};

type UsuarioDetalhe = Usuario & {
  escolas: Array<{ id_escola: number; nome_escola: string }>;
};

type Escola = { id_escola: number; nome_escola: string };

export default function GestaoUsuarios() {
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [escolas, setEscolas] = useState<Escola[]>([]);
  const [editando, setEditando] = useState<UsuarioDetalhe | null>(null);
  const [novoAberto, setNovoAberto] = useState(false);

  // form do novo
  const [form, setForm] = useState({
    nome: '', email: '', senha: '',
    perfil: 'acompanhamento' as 'admin' | 'acompanhamento',
    escolasSel: [] as number[],
  });

  async function recarregar() {
    const us = await api<Usuario[]>('/api/usuarios');
    setUsuarios(us);
  }

  useEffect(() => {
    recarregar();
    api<Escola[]>('/api/escolas').then(setEscolas);
  }, []);

  async function abrirEdicao(id: number) {
    const u = await api<UsuarioDetalhe>(`/api/usuarios/${id}`);
    setEditando(u);
  }

  async function salvarNovo() {
    try {
      await api('/api/usuarios', {
        method: 'POST',
        body: {
          nome: form.nome,
          email: form.email,
          senha: form.senha,
          perfil: form.perfil,
          escolas: form.perfil === 'acompanhamento' ? form.escolasSel : [],
        },
      });
      toast.success('Usuário criado');
      setNovoAberto(false);
      setForm({ nome: '', email: '', senha: '', perfil: 'acompanhamento', escolasSel: [] });
      recarregar();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  async function salvarEdicao() {
    if (!editando) return;
    try {
      await api(`/api/usuarios/${editando.id}`, {
        method: 'PUT',
        body: {
          nome: editando.nome,
          email: editando.email,
          perfil: editando.perfil,
          ativo: !!editando.ativo,
          escolas: editando.escolas.map(e => e.id_escola),
        },
      });
      toast.success('Atualizado');
      setEditando(null);
      recarregar();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  async function excluir(id: number) {
    if (!confirm('Excluir este usuário?')) return;
    try {
      await api(`/api/usuarios/${id}`, { method: 'DELETE' });
      toast.success('Excluído');
      recarregar();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  function toggleEscolaForm(id: number) {
    setForm(f => ({
      ...f,
      escolasSel: f.escolasSel.includes(id)
        ? f.escolasSel.filter(x => x !== id)
        : [...f.escolasSel, id],
    }));
  }
  function toggleEscolaEdit(id: number) {
    if (!editando) return;
    const escolaObj = escolas.find(e => e.id_escola === id)!;
    setEditando({
      ...editando,
      escolas: editando.escolas.find(e => e.id_escola === id)
        ? editando.escolas.filter(e => e.id_escola !== id)
        : [...editando.escolas, escolaObj],
    });
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Usuários</h1>
        <Button onClick={() => setNovoAberto(true)}>
          <UserPlus className="w-4 h-4 mr-2" /> Novo usuário
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle>{usuarios.length} usuários</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2">
            {usuarios.map(u => (
              <div key={u.id} className="flex items-center gap-3 p-3 border rounded-md">
                <div className="flex-1">
                  <div className="font-medium">{u.nome}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </div>
                <Badge variant={u.perfil === 'admin' ? 'default' : 'secondary'}>
                  {u.perfil}
                </Badge>
                {!u.ativo && <Badge variant="outline">inativo</Badge>}
                {u.perfil === 'acompanhamento' && (
                  <Badge variant="outline">{u.total_escolas} escolas</Badge>
                )}
                <Button variant="ghost" size="sm" onClick={() => abrirEdicao(u.id)}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="sm"
                  onClick={() => excluir(u.id)}
                  className="text-rose-600">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Modal novo */}
      <Dialog open={novoAberto} onOpenChange={setNovoAberto}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Novo usuário</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Nome</Label>
              <Input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>E-mail</Label>
              <Input type="email" value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Senha (mínimo 6 caracteres)</Label>
              <Input type="text" value={form.senha}
                onChange={(e) => setForm({ ...form, senha: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Perfil</Label>
              <Select value={form.perfil}
                onValueChange={(v: any) => setForm({ ...form, perfil: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="acompanhamento">Acompanhamento</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.perfil === 'acompanhamento' && (
              <div className="space-y-1">
                <Label>Escolas vinculadas</Label>
                <div className="border rounded-md p-2 max-h-48 overflow-auto">
                  {escolas.map(e => (
                    <label key={e.id_escola}
                      className="flex items-center gap-2 text-sm py-1">
                      <Checkbox
                        checked={form.escolasSel.includes(e.id_escola)}
                        onCheckedChange={() => toggleEscolaForm(e.id_escola)}
                      />
                      {e.nome_escola}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNovoAberto(false)}>Cancelar</Button>
            <Button onClick={salvarNovo}>Criar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal editar */}
      <Dialog open={!!editando} onOpenChange={(v) => !v && setEditando(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Editar usuário</DialogTitle></DialogHeader>
          {editando && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label>Nome</Label>
                <Input value={editando.nome}
                  onChange={(e) => setEditando({ ...editando, nome: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>E-mail</Label>
                <Input value={editando.email}
                  onChange={(e) => setEditando({ ...editando, email: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Perfil</Label>
                <Select value={editando.perfil}
                  onValueChange={(v: any) => setEditando({ ...editando, perfil: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="acompanhamento">Acompanhamento</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={!!editando.ativo}
                  onCheckedChange={(v) => setEditando({ ...editando, ativo: v ? 1 : 0 })} />
                Usuário ativo
              </label>
              {editando.perfil === 'acompanhamento' && (
                <div className="space-y-1">
                  <Label>Escolas vinculadas</Label>
                  <div className="border rounded-md p-2 max-h-48 overflow-auto">
                    {escolas.map(e => (
                      <label key={e.id_escola}
                        className="flex items-center gap-2 text-sm py-1">
                        <Checkbox
                          checked={!!editando.escolas.find(x => x.id_escola === e.id_escola)}
                          onCheckedChange={() => toggleEscolaEdit(e.id_escola)}
                        />
                        {e.nome_escola}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditando(null)}>Cancelar</Button>
            <Button onClick={salvarEdicao}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
