#![cfg(test)]
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Env,
};

struct Ctx<'a> {
    c: VoloClient<'a>,
    owner: Address,
    recipient: Address,
    token: Address,
}

fn setup<'a>(env: &'a Env) -> Ctx<'a> {
    env.mock_all_auths();
    env.ledger().set_timestamp(DAY * 100); // day 100 = Saturday
    let admin = Address::generate(env);
    let executor = Address::generate(env);
    let owner = Address::generate(env);
    let recipient = Address::generate(env);
    let sac = env.register_stellar_asset_contract_v2(admin);
    let token = sac.address();
    StellarAssetClient::new(env, &token).mint(&owner, &1000);
    let id = env.register(Volo, ());
    let c = VoloClient::new(env, &id);
    c.init(&executor);
    TokenClient::new(env, &token).approve(&owner, &id, &1000, &10_000);
    Ctx { c, owner, recipient, token }
}

fn make(x: &Ctx, per_run: i128, cap: i128, exp: u64, wd: u32) -> u32 {
    x.c.create_rule(&x.owner, &x.recipient, &x.token, &per_run, &cap, &exp, &wd)
}

#[test]
fn happy_path_moves_funds() {
    let env = Env::default();
    let x = setup(&env);
    let id = make(&x, 100, 300, DAY * 200, 7);
    x.c.execute(&id, &50);
    let t = TokenClient::new(&env, &x.token);
    assert_eq!(t.balance(&x.recipient), 50);
    assert_eq!(t.balance(&x.owner), 950);
}

#[test]
fn rejects_over_per_run() {
    let env = Env::default();
    let x = setup(&env);
    let id = make(&x, 100, 300, DAY * 200, 7);
    assert_eq!(x.c.try_execute(&id, &101), Err(Ok(Error::OverPerRun)));
}

#[test]
fn rejects_second_run_same_day() {
    let env = Env::default();
    let x = setup(&env);
    let id = make(&x, 100, 300, DAY * 200, 7);
    x.c.execute(&id, &100);
    assert_eq!(x.c.try_execute(&id, &100), Err(Ok(Error::AlreadyRanToday)));
}

#[test]
fn rejects_over_total_cap() {
    let env = Env::default();
    let x = setup(&env);
    let id = make(&x, 100, 150, DAY * 200, 7);
    x.c.execute(&id, &100);
    env.ledger().set_timestamp(DAY * 101);
    assert_eq!(x.c.try_execute(&id, &100), Err(Ok(Error::OverTotal)));
}

#[test]
fn rejects_after_expiry() {
    let env = Env::default();
    let x = setup(&env);
    let id = make(&x, 100, 300, DAY * 101, 7);
    env.ledger().set_timestamp(DAY * 102);
    assert_eq!(x.c.try_execute(&id, &10), Err(Ok(Error::Expired)));
}

#[test]
fn weekday_is_enforced() {
    let env = Env::default();
    let x = setup(&env);
    let wrong = make(&x, 100, 300, DAY * 200, 1); // Monday
    assert_eq!(x.c.try_execute(&wrong, &10), Err(Ok(Error::WrongDay)));
    let right = make(&x, 100, 300, DAY * 200, 6); // Saturday
    x.c.execute(&right, &10);
}

#[test]
fn cancel_stops_execution() {
    let env = Env::default();
    let x = setup(&env);
    let id = make(&x, 100, 300, DAY * 200, 7);
    x.c.cancel(&id);
    assert_eq!(x.c.try_execute(&id, &10), Err(Ok(Error::Inactive)));
}

#[test]
fn rejects_bad_params() {
    let env = Env::default();
    let x = setup(&env);
    let r = x.c.try_create_rule(&x.owner, &x.recipient, &x.token, &100, &50, &(DAY * 200), &7);
    assert_eq!(r, Err(Ok(Error::BadParams)));
}
